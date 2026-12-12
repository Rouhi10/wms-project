from decimal import Decimal, ROUND_HALF_UP
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.audit.services import AuditService
from apps.catalog.models import PriceHistory, Product, StockMovement
from apps.catalog.services import StockGuardService
from apps.parties.models import Party
from apps.parties.services import PartyService
from .exceptions import InvalidInvoiceStateError, ReturnLimitExceededError
from .models import Invoice, InvoiceItem

TWO_PLACES = Decimal('0.01')
HUNDRED = Decimal('100')
ZERO = Decimal('0.00')


class PricingTaxCalculator:
    @staticmethod
    def _to_decimal(value, field_name: str) -> Decimal:
        if isinstance(value, float):
            raise ValidationError({field_name: 'مقادیر مالی نباید از نوع float باشند.'})
        try:
            return Decimal(str(value))
        except Exception:
            raise ValidationError({field_name: 'مقدار عددی نامعتبر است.'})

    @staticmethod
    def calculate(items_with_products: list[tuple[dict, Product]], global_discount_pct: Decimal) -> dict:
        if global_discount_pct < ZERO or global_discount_pct > HUNDRED:
            raise ValidationError({'global_discount_pct': 'تخفیف کلی باید بین ۰ تا ۱۰۰ درصد باشد.'})

        calculated_items = []
        subtotal = ZERO
        total_discount = ZERO
        total_tax = ZERO

        for item_data, product in items_with_products:
            quantity = int(item_data['quantity'])
            if quantity <= 0:
                raise ValidationError({'quantity': 'تعداد کالا باید بزرگ‌تر از صفر باشد.'})

            unit_price = PricingTaxCalculator._to_decimal(item_data['unit_price'], 'unit_price')
            if unit_price < ZERO:
                raise ValidationError({'unit_price': 'قیمت واحد نمی‌تواند منفی باشد.'})

            row_discount_pct = PricingTaxCalculator._to_decimal(
                item_data.get('row_discount_pct', ZERO), 'row_discount_pct'
            )
            if row_discount_pct < ZERO or row_discount_pct > HUNDRED:
                raise ValidationError({'row_discount_pct': 'درصد تخفیف ردیف باید بین ۰ تا ۱۰۰ باشد.'})

            row_gross = (unit_price * Decimal(quantity)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
            row_discount = (row_gross * (row_discount_pct / HUNDRED)).quantize(
                TWO_PLACES, rounding=ROUND_HALF_UP
            )
            after_row_discount = row_gross - row_discount

            global_discount_share = (
                after_row_discount * (global_discount_pct / HUNDRED)
            ).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
            taxable_base = after_row_discount - global_discount_share

            tax_rate = (
                PricingTaxCalculator._to_decimal(item_data['tax_rate'], 'tax_rate')
                if item_data.get('tax_rate') is not None
                else product.category.get_effective_tax_rate()
            )
            tax_amount = (taxable_base * (tax_rate / HUNDRED)).quantize(
                TWO_PLACES, rounding=ROUND_HALF_UP
            )
            line_total = (taxable_base + tax_amount).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

            subtotal += row_gross
            total_discount += row_discount + global_discount_share
            total_tax += tax_amount

            calculated_items.append({
                'product': product,
                'quantity': quantity,
                'unit_price': unit_price.quantize(TWO_PLACES, rounding=ROUND_HALF_UP),
                'row_discount_pct': row_discount_pct.quantize(TWO_PLACES, rounding=ROUND_HALF_UP),
                'tax_rate': tax_rate.quantize(TWO_PLACES, rounding=ROUND_HALF_UP),
                'tax_amount': tax_amount,
                'line_total': line_total,
            })

        net_payable = (subtotal - total_discount + total_tax).quantize(
            TWO_PLACES, rounding=ROUND_HALF_UP
        )

        return {
            'items': calculated_items,
            'subtotal': subtotal,
            'total_discount': total_discount,
            'total_tax': total_tax,
            'net_payable': net_payable,
        }


class InvoiceService:
    @staticmethod
    def _generate_invoice_number() -> str:
        last_invoice = Invoice.objects.order_by('-id').first()
        next_num = 1
        if last_invoice and last_invoice.invoice_number.startswith('INV-'):
            try:
                next_num = int(last_invoice.invoice_number.split('-')[-1]) + 1
            except ValueError:
                next_num = last_invoice.id + 1
        elif last_invoice:
            next_num = last_invoice.id + 1

        candidate = f'INV-{next_num:05d}'
        while Invoice.objects.filter(invoice_number=candidate).exists():
            next_num += 1
            candidate = f'INV-{next_num:05d}'
        return candidate

    @staticmethod
    def serialize_invoice_state(invoice: Invoice) -> dict:
        return {
            'id': invoice.id,
            'invoice_number': invoice.invoice_number,
            'doc_type': invoice.doc_type,
            'status': invoice.status,
            'payment_method': invoice.payment_method,
            'party_id': invoice.party_id,
            'global_discount_pct': invoice.global_discount_pct,
            'subtotal': invoice.subtotal,
            'total_discount': invoice.total_discount,
            'total_tax': invoice.total_tax,
            'net_payable': invoice.net_payable,
            'finalized_at': invoice.finalized_at,
            'items': [
                {
                    'product_id': it.product_id,
                    'quantity': it.quantity,
                    'unit_price': it.unit_price,
                    'unit_cost_at_sale': it.unit_cost_at_sale,
                    'row_discount_pct': it.row_discount_pct,
                    'tax_rate': it.tax_rate,
                    'tax_amount': it.tax_amount,
                    'line_total': it.line_total,
                }
                for it in invoice.items.order_by('id')
            ],
        }

    @staticmethod
    def _validate_header_and_items(doc_type: str, payment_method: str, party: Party | None, items_data: list):
        if doc_type not in (Invoice.DocType.SALE, Invoice.DocType.PURCHASE):
            raise ValidationError({'doc_type': 'نوع سند باید فروش (SALE) یا خرید (PURCHASE) باشد.'})

        if payment_method not in Invoice.PaymentMethod.values:
            raise ValidationError({'payment_method': 'روش پرداخت نامعتبر است.'})

        if not items_data:
            raise ValidationError({'items': 'فاکتور باید حداقل یک ردیف کالا داشته باشد.'})

        if party is None:
            if doc_type != Invoice.DocType.SALE or payment_method not in (
                Invoice.PaymentMethod.CASH,
                Invoice.PaymentMethod.POS,
            ):
                raise ValidationError({
                    'party': 'فروش بدون انتخاب طرف حساب (مشتری مهمان) فقط برای فاکتور فروش نقدی یا کارتخوان مجاز است.'
                })
        elif not party.is_active:
            raise ValidationError({'party': 'طرف حساب انتخاب‌شده غیرفعال است.'})

    @staticmethod
    def _resolve_items_products(items_data: list, doc_type: str) -> list[tuple[dict, Product]]:
        product_ids = []
        for row in items_data:
            pid = row['product'].id if isinstance(row.get('product'), Product) else row.get('product_id') or row.get('product')
            if not pid:
                raise ValidationError({'items': 'شناسه کالا در ردیف فاکتور الزامی است.'})
            product_ids.append(int(pid))

        products_map = {
            p.id: p
            for p in Product.objects.filter(id__in=set(product_ids)).select_related(
                'category', 'category__parent', 'shelf', 'shelf__warehouse'
            )
        }

        resolved = []
        for row in items_data:
            pid = row['product'].id if isinstance(row.get('product'), Product) else int(row.get('product_id') or row.get('product'))
            product = products_map.get(pid)
            if not product:
                raise ValidationError({'items': f'کالای با شناسه {pid} یافت نشد.'})
            if not product.is_active:
                raise ValidationError({'items': f'کالای «{product.name}» غیرفعال است و نمی‌تواند در فاکتور قرار گیرد.'})

            normalized_row = dict(row)
            if normalized_row.get('unit_price') is None:
                normalized_row['unit_price'] = (
                    product.selling_price
                    if doc_type == Invoice.DocType.SALE
                    else product.last_purchase_price
                )
            resolved.append((normalized_row, product))

        return resolved

    @staticmethod
    def create_draft(data: dict, items_data: list, user) -> Invoice:
        doc_type = data['doc_type']
        payment_method = data.get('payment_method', Invoice.PaymentMethod.CASH)
        party = data.get('party')
        if party is None and data.get('party_id') is not None:
            party = Party.objects.get(pk=data['party_id'])

        global_discount_pct = PricingTaxCalculator._to_decimal(
            data.get('global_discount_pct', ZERO), 'global_discount_pct'
        )

        InvoiceService._validate_header_and_items(doc_type, payment_method, party, items_data)
        resolved = InvoiceService._resolve_items_products(items_data, doc_type)
        calc = PricingTaxCalculator.calculate(resolved, global_discount_pct)

        with transaction.atomic():
            invoice = Invoice.objects.create(
                invoice_number=InvoiceService._generate_invoice_number(),
                doc_type=doc_type,
                status=Invoice.Status.DRAFT,
                payment_method=payment_method,
                party=party,
                created_by=user,
                global_discount_pct=global_discount_pct.quantize(TWO_PLACES, rounding=ROUND_HALF_UP),
                subtotal=calc['subtotal'],
                total_discount=calc['total_discount'],
                total_tax=calc['total_tax'],
                net_payable=calc['net_payable'],
            )

            InvoiceItem.objects.bulk_create([
                InvoiceItem(
                    invoice=invoice,
                    product=it['product'],
                    quantity=it['quantity'],
                    unit_price=it['unit_price'],
                    row_discount_pct=it['row_discount_pct'],
                    tax_rate=it['tax_rate'],
                    tax_amount=it['tax_amount'],
                    line_total=it['line_total'],
                )
                for it in calc['items']
            ])

            after_state = InvoiceService.serialize_invoice_state(invoice)
            AuditService.log_event(
                user=user,
                action_type='INVOICE_CREATE',
                target_model='Invoice',
                target_id=invoice.id,
                before_state=None,
                after_state=after_state,
            )
            return invoice

    @staticmethod
    def update_draft(invoice: Invoice, data: dict, items_data: list | None, user) -> Invoice:
        with transaction.atomic():
            locked_invoice = Invoice.objects.select_for_update().get(pk=invoice.pk)
            if locked_invoice.status != Invoice.Status.DRAFT:
                raise InvalidInvoiceStateError('تنها فاکتورهای پیش‌نویس قابل ویرایش هستند.')

            before_state = InvoiceService.serialize_invoice_state(locked_invoice)

            doc_type = data.get('doc_type', locked_invoice.doc_type)
            payment_method = data.get('payment_method', locked_invoice.payment_method)
            if 'party' in data:
                party = data['party']
            elif 'party_id' in data:
                party = Party.objects.get(pk=data['party_id']) if data['party_id'] is not None else None
            else:
                party = locked_invoice.party

            global_discount_pct = PricingTaxCalculator._to_decimal(
                data.get('global_discount_pct', locked_invoice.global_discount_pct),
                'global_discount_pct',
            )

            if items_data is None:
                items_data = [
                    {
                        'product': it.product,
                        'quantity': it.quantity,
                        'unit_price': it.unit_price,
                        'row_discount_pct': it.row_discount_pct,
                    }
                    for it in locked_invoice.items.select_related('product').order_by('id')
                ]

            InvoiceService._validate_header_and_items(doc_type, payment_method, party, items_data)
            resolved = InvoiceService._resolve_items_products(items_data, doc_type)
            calc = PricingTaxCalculator.calculate(resolved, global_discount_pct)

            locked_invoice.doc_type = doc_type
            locked_invoice.payment_method = payment_method
            locked_invoice.party = party
            locked_invoice.global_discount_pct = global_discount_pct.quantize(
                TWO_PLACES, rounding=ROUND_HALF_UP
            )
            locked_invoice.subtotal = calc['subtotal']
            locked_invoice.total_discount = calc['total_discount']
            locked_invoice.total_tax = calc['total_tax']
            locked_invoice.net_payable = calc['net_payable']
            locked_invoice.save()

            locked_invoice.items.all().delete()
            InvoiceItem.objects.bulk_create([
                InvoiceItem(
                    invoice=locked_invoice,
                    product=it['product'],
                    quantity=it['quantity'],
                    unit_price=it['unit_price'],
                    row_discount_pct=it['row_discount_pct'],
                    tax_rate=it['tax_rate'],
                    tax_amount=it['tax_amount'],
                    line_total=it['line_total'],
                )
                for it in calc['items']
            ])

            after_state = InvoiceService.serialize_invoice_state(locked_invoice)
            AuditService.log_event(
                user=user,
                action_type='INVOICE_UPDATE',
                target_model='Invoice',
                target_id=locked_invoice.id,
                before_state=before_state,
                after_state=after_state,
            )
            return locked_invoice

    @staticmethod
    def delete_draft(invoice: Invoice, user) -> None:
        with transaction.atomic():
            locked_invoice = Invoice.objects.select_for_update().get(pk=invoice.pk)
            if locked_invoice.status != Invoice.Status.DRAFT:
                raise InvalidInvoiceStateError('تنها فاکتورهای پیش‌نویس قابل حذف هستند.')

            before_state = InvoiceService.serialize_invoice_state(locked_invoice)
            invoice_id = locked_invoice.id
            locked_invoice.delete()

            AuditService.log_event(
                user=user,
                action_type='INVOICE_DELETE',
                target_model='Invoice',
                target_id=invoice_id,
                before_state=before_state,
                after_state=None,
            )

    @staticmethod
    def finalize_invoice(invoice_id: int, user) -> Invoice:
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
            if invoice.status != Invoice.Status.DRAFT:
                raise InvalidInvoiceStateError('تنها فاکتورهای پیش‌نویس قابل نهایی‌سازی هستند.')

            before_state = InvoiceService.serialize_invoice_state(invoice)
            items = list(
                invoice.items.select_related(
                    'product',
                    'product__category',
                    'product__category__parent',
                ).order_by('id')
            )
            if not items:
                raise ValidationError({'items': 'فاکتور بدون ردیف کالا قابل نهایی‌سازی نیست.'})

            InvoiceService._validate_header_and_items(
                invoice.doc_type,
                invoice.payment_method,
                invoice.party,
                items,
            )

            locked_products = StockGuardService.lock_products_for_update(
                [it.product_id for it in items]
            )

            for item in items:
                product = locked_products[item.product_id]
                if not product.is_active:
                    raise ValidationError({
                        'items': f'کالای «{product.name}» غیرفعال شده است و امکان نهایی‌سازی وجود ندارد.'
                    })

            calc = PricingTaxCalculator.calculate(
                [
                    (
                        {
                            'quantity': it.quantity,
                            'unit_price': it.unit_price,
                            'row_discount_pct': it.row_discount_pct,
                        },
                        locked_products[it.product_id],
                    )
                    for it in items
                ],
                invoice.global_discount_pct,
            )

            if invoice.doc_type == Invoice.DocType.SALE:
                StockGuardService.validate_stock_availability(locked_products, items)

                for item, calc_item in zip(items, calc['items']):
                    product = locked_products[item.product_id]
                    # Price Lock: freeze unit_price & record unit_cost_at_sale
                    item.unit_price = calc_item['unit_price']
                    item.unit_cost_at_sale = product.last_purchase_price
                    item.tax_rate = calc_item['tax_rate']
                    item.tax_amount = calc_item['tax_amount']
                    item.line_total = calc_item['line_total']
                    item.save()

                    StockGuardService.apply_stock_change(
                        product=product,
                        quantity_change=-item.quantity,
                        movement_type=StockMovement.MovementType.OUT,
                        invoice=invoice,
                    )

                invoice.subtotal = calc['subtotal']
                invoice.total_discount = calc['total_discount']
                invoice.total_tax = calc['total_tax']
                invoice.net_payable = calc['net_payable']
                invoice.status = Invoice.Status.FINAL
                invoice.finalized_at = timezone.now()
                invoice.save()

                if invoice.party_id and invoice.payment_method == Invoice.PaymentMethod.CREDIT:
                    PartyService.update_balance(invoice.party_id, invoice.net_payable)

            elif invoice.doc_type == Invoice.DocType.PURCHASE:
                for item, calc_item in zip(items, calc['items']):
                    product = locked_products[item.product_id]
                    item.unit_price = calc_item['unit_price']
                    item.tax_rate = calc_item['tax_rate']
                    item.tax_amount = calc_item['tax_amount']
                    item.line_total = calc_item['line_total']
                    item.save()

                    StockGuardService.apply_stock_change(
                        product=product,
                        quantity_change=item.quantity,
                        movement_type=StockMovement.MovementType.IN,
                        invoice=invoice,
                    )

                    old_purchase = product.last_purchase_price
                    old_selling = product.selling_price
                    new_purchase = item.unit_price

                    if new_purchase != old_purchase:
                        product.last_purchase_price = new_purchase
                        product.selling_price = product.calculate_selling_price()
                        product.save(update_fields=['last_purchase_price', 'selling_price'])

                        if (
                            product.last_purchase_price != old_purchase
                            or product.selling_price != old_selling
                        ):
                            PriceHistory.objects.create(
                                product=product,
                                changed_by=user,
                                source_invoice=invoice,
                                old_purchase_price=old_purchase,
                                new_purchase_price=product.last_purchase_price,
                                old_selling_price=old_selling,
                                new_selling_price=product.selling_price,
                            )

                invoice.subtotal = calc['subtotal']
                invoice.total_discount = calc['total_discount']
                invoice.total_tax = calc['total_tax']
                invoice.net_payable = calc['net_payable']
                invoice.status = Invoice.Status.FINAL
                invoice.finalized_at = timezone.now()
                invoice.save()

                if invoice.party_id and invoice.payment_method == Invoice.PaymentMethod.CREDIT:
                    PartyService.update_balance(invoice.party_id, -invoice.net_payable)

            after_state = InvoiceService.serialize_invoice_state(invoice)
            AuditService.log_event(
                user=user,
                action_type='INVOICE_FINALIZE',
                target_model='Invoice',
                target_id=invoice.id,
                before_state=before_state,
                after_state=after_state,
            )
            return invoice

    @staticmethod
    def process_return(parent_invoice_id: int, items_data: list, user) -> Invoice:
        if not items_data:
            raise ValidationError({'items': 'حداقل یک ردیف برای مرجوعی الزامی است.'})

        with transaction.atomic():
            parent_invoice = Invoice.objects.select_for_update().get(pk=parent_invoice_id)
            if parent_invoice.status != Invoice.Status.FINAL or parent_invoice.doc_type not in (
                Invoice.DocType.SALE,
                Invoice.DocType.PURCHASE,
            ):
                raise InvalidInvoiceStateError(
                    'مرجوعی تنها برای فاکتورهای نهایی فروش یا خرید مجاز است.'
                )

            parent_items_qs = (
                InvoiceItem.objects.filter(invoice=parent_invoice)
                .select_related('product')
                .order_by('id')
                .select_for_update()
            )
            parent_items_by_id = {it.id: it for it in parent_items_qs}
            parent_items_by_product = {}
            for it in parent_items_qs:
                parent_items_by_product.setdefault(it.product_id, it)

            aggregated_qty: dict[int, int] = {}
            for row in items_data:
                qty = int(row.get('quantity', 0))
                if qty <= 0:
                    raise ValidationError({'quantity': 'تعداد مرجوعی باید بزرگ‌تر از صفر باشد.'})

                item_id = row.get('invoice_item_id')
                if item_id is not None:
                    parent_item = parent_items_by_id.get(int(item_id))
                elif row.get('product_id') is not None:
                    parent_item = parent_items_by_product.get(int(row['product_id']))
                else:
                    parent_item = None

                if parent_item is None:
                    raise ValidationError({'items': 'ردیف انتخاب‌شده متعلق به فاکتور مرجع نیست.'})

                aggregated_qty[parent_item.id] = aggregated_qty.get(parent_item.id, 0) + qty

            selected_parent_items = [parent_items_by_id[iid] for iid in sorted(aggregated_qty.keys())]
            locked_products = StockGuardService.lock_products_for_update(
                [it.product_id for it in selected_parent_items]
            )

            cap_violations = []
            for p_item in selected_parent_items:
                req_qty = aggregated_qty[p_item.id]
                remaining = p_item.quantity - p_item.returned_quantity
                if req_qty > remaining:
                    product = locked_products[p_item.product_id]
                    cap_violations.append({
                        'invoice_item_id': p_item.id,
                        'product_id': product.id,
                        'sku': product.sku,
                        'name': product.name,
                        'requested': req_qty,
                        'remaining_returnable': remaining,
                    })

            if cap_violations:
                raise ReturnLimitExceededError(
                    'مقدار مرجوعی بیش از سقف قابل برگشت در فاکتور مرجع است.',
                    details=cap_violations,
                )

            if parent_invoice.doc_type == Invoice.DocType.PURCHASE:
                StockGuardService.validate_stock_availability(
                    locked_products,
                    [
                        {'product_id': p_item.product_id, 'quantity': aggregated_qty[p_item.id]}
                        for p_item in selected_parent_items
                    ],
                )

            before_state = InvoiceService.serialize_invoice_state(parent_invoice)

            calc = PricingTaxCalculator.calculate(
                [
                    (
                        {
                            'quantity': aggregated_qty[p_item.id],
                            'unit_price': p_item.unit_price,
                            'row_discount_pct': p_item.row_discount_pct,
                            'tax_rate': p_item.tax_rate,
                        },
                        locked_products[p_item.product_id],
                    )
                    for p_item in selected_parent_items
                ],
                parent_invoice.global_discount_pct,
            )

            return_doc_type = (
                Invoice.DocType.RETURN_SALE
                if parent_invoice.doc_type == Invoice.DocType.SALE
                else Invoice.DocType.RETURN_PURCHASE
            )
            now = timezone.now()
            return_invoice = Invoice.objects.create(
                invoice_number=InvoiceService._generate_invoice_number(),
                doc_type=return_doc_type,
                status=Invoice.Status.FINAL,
                payment_method=parent_invoice.payment_method,
                party=parent_invoice.party,
                parent_invoice=parent_invoice,
                created_by=user,
                global_discount_pct=parent_invoice.global_discount_pct,
                subtotal=calc['subtotal'],
                total_discount=calc['total_discount'],
                total_tax=calc['total_tax'],
                net_payable=calc['net_payable'],
                finalized_at=now,
            )

            return_items_to_create = []
            for p_item, calc_item in zip(selected_parent_items, calc['items']):
                req_qty = aggregated_qty[p_item.id]
                p_item.returned_quantity += req_qty
                p_item.save(update_fields=['returned_quantity'])

                return_items_to_create.append(
                    InvoiceItem(
                        invoice=return_invoice,
                        product=calc_item['product'],
                        quantity=req_qty,
                        unit_price=p_item.unit_price,
                        unit_cost_at_sale=p_item.unit_cost_at_sale,
                        row_discount_pct=p_item.row_discount_pct,
                        tax_rate=p_item.tax_rate,
                        tax_amount=calc_item['tax_amount'],
                        line_total=calc_item['line_total'],
                    )
                )

                product = locked_products[p_item.product_id]
                if return_doc_type == Invoice.DocType.RETURN_SALE:
                    StockGuardService.apply_stock_change(
                        product=product,
                        quantity_change=req_qty,
                        movement_type=StockMovement.MovementType.RETURN_IN,
                        invoice=return_invoice,
                    )
                else:
                    StockGuardService.apply_stock_change(
                        product=product,
                        quantity_change=-req_qty,
                        movement_type=StockMovement.MovementType.RETURN_OUT,
                        invoice=return_invoice,
                    )

            InvoiceItem.objects.bulk_create(return_items_to_create)

            if (
                parent_invoice.party_id
                and parent_invoice.payment_method == Invoice.PaymentMethod.CREDIT
            ):
                if return_doc_type == Invoice.DocType.RETURN_SALE:
                    PartyService.update_balance(parent_invoice.party_id, -return_invoice.net_payable)
                else:
                    PartyService.update_balance(parent_invoice.party_id, return_invoice.net_payable)

            AuditService.log_event(
                user=user,
                action_type='INVOICE_RETURN',
                target_model='Invoice',
                target_id=return_invoice.id,
                before_state=before_state,
                after_state=InvoiceService.serialize_invoice_state(return_invoice),
            )
            return return_invoice

    @staticmethod
    def cancel_invoice(invoice_id: int, user) -> Invoice:
        with transaction.atomic():
            invoice = Invoice.objects.select_for_update().get(pk=invoice_id)
            if invoice.status != Invoice.Status.FINAL or invoice.doc_type not in (
                Invoice.DocType.SALE,
                Invoice.DocType.PURCHASE,
            ):
                raise InvalidInvoiceStateError('تنها فاکتورهای نهایی فروش یا خرید قابل ابطال هستند.')

            if (
                invoice.items.filter(returned_quantity__gt=0).exists()
                or Invoice.objects.filter(parent_invoice=invoice).exists()
            ):
                raise InvalidInvoiceStateError(
                    'فاکتوری که دارای سند مرجوعی است قابل ابطال نیست.'
                )

            before_state = InvoiceService.serialize_invoice_state(invoice)
            items = list(invoice.items.order_by('id'))
            locked_products = StockGuardService.lock_products_for_update(
                [it.product_id for it in items]
            )

            if invoice.doc_type == Invoice.DocType.PURCHASE:
                StockGuardService.validate_stock_availability(locked_products, items)

            for item in items:
                product = locked_products[item.product_id]
                delta = item.quantity if invoice.doc_type == Invoice.DocType.SALE else -item.quantity
                StockGuardService.apply_stock_change(
                    product=product,
                    quantity_change=delta,
                    movement_type=StockMovement.MovementType.CANCEL_REVERSAL,
                    invoice=invoice,
                )

            if invoice.party_id and invoice.payment_method == Invoice.PaymentMethod.CREDIT:
                if invoice.doc_type == Invoice.DocType.SALE:
                    PartyService.update_balance(invoice.party_id, -invoice.net_payable)
                else:
                    PartyService.update_balance(invoice.party_id, invoice.net_payable)

            invoice.status = Invoice.Status.CANCELED
            invoice.save(update_fields=['status'])

            AuditService.log_event(
                user=user,
                action_type='INVOICE_CANCEL',
                target_model='Invoice',
                target_id=invoice.id,
                before_state=before_state,
                after_state=InvoiceService.serialize_invoice_state(invoice),
            )
            return invoice
