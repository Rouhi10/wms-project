class DomainConflictError(Exception):
    code = 'DOMAIN_CONFLICT'

    def __init__(self, message: str, details=None):
        super().__init__(message)
        self.message = message
        self.details = details


class InsufficientStockError(DomainConflictError):
    code = 'INSUFFICIENT_STOCK'


class InvalidInvoiceStateError(DomainConflictError):
    code = 'INVALID_INVOICE_STATE'


class ReturnLimitExceededError(DomainConflictError):
    code = 'RETURN_LIMIT_EXCEEDED'
