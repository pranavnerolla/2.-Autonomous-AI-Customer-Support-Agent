from fastapi import HTTPException, status


class AppError(HTTPException):
    """Base application HTTP error with structured detail."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(
            status_code=status_code,
            detail={"code": code, "message": message},
        )


class ServiceNotConfiguredError(AppError):
    def __init__(self, message: str, code: str = "SERVICE_NOT_CONFIGURED") -> None:
        super().__init__(status.HTTP_503_SERVICE_UNAVAILABLE, code, message)


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Authentication required") -> None:
        super().__init__(status.HTTP_401_UNAUTHORIZED, "UNAUTHORIZED", message)


class ForbiddenError(AppError):
    def __init__(self, message: str = "Access denied") -> None:
        super().__init__(status.HTTP_403_FORBIDDEN, "FORBIDDEN", message)


class NotFoundError(AppError):
    def __init__(self, message: str = "Resource not found") -> None:
        super().__init__(status.HTTP_404_NOT_FOUND, "NOT_FOUND", message)


class ValidationError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(status.HTTP_422_UNPROCESSABLE_CONTENT, "VALIDATION_ERROR", message)


class AIProviderError(AppError):
    def __init__(self, message: str, code: str = "AI_PROVIDER_ERROR") -> None:
        super().__init__(status.HTTP_502_BAD_GATEWAY, code, message)
