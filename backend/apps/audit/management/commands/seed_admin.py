from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

User = get_user_model()


class Command(BaseCommand):
    help = 'Seed default operator account (admin / admin1234) for local development.'

    def handle(self, *args, **options):
        user, created = User.objects.get_or_create(
            username='admin',
            defaults={
                'is_staff': True,
                'is_superuser': True,
            },
        )
        if created:
            user.set_password('admin1234')
            user.save()
            self.stdout.write(self.style.SUCCESS('Created default operator: admin / admin1234'))
        else:
            self.stdout.write(self.style.WARNING('Operator "admin" already exists.'))
