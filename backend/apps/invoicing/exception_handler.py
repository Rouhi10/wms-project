from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from .exceptions import DomainConflictError


def custom_exception_handler(exc, context):
    if isinstance(exc, DomainConflictError):
        payload = {
            'code': exc.code,
            'detail': exc.message,
        }
        if exc.details is not None:
            payload['details'] = exc.details
        return Response(payload, status=status.HTTP_409_CONFLICT)

    return drf_exception_handler(exc, context)
