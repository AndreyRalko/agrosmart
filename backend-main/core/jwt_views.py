from rest_framework.exceptions import Throttled
from rest_framework.throttling import AnonRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView


class LoginRateThrottle(AnonRateThrottle):
    scope = "login"

    def get_ident(self, request):
        remote = request.META.get("REMOTE_ADDR")
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        if remote in {"127.0.0.1", "::1"} and forwarded:
            return forwarded.split(",")[0].strip()
        return super().get_ident(request)

    def get_cache_key(self, request, view):
        username = ""
        try:
            username = str(request.data.get("username") or "")[:80]
        except Exception:
            username = ""
        ident = f"{self.get_ident(request)}:{username}"
        return self.cache_format % {"scope": self.scope, "ident": ident}


class RefreshRateThrottle(AnonRateThrottle):
    scope = "refresh"

    def get_ident(self, request):
        remote = request.META.get("REMOTE_ADDR")
        forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
        if remote in {"127.0.0.1", "::1"} and forwarded:
            return forwarded.split(",")[0].strip()
        return super().get_ident(request)


class _ThrottledMessageMixin:
    def throttled(self, request, wait):
        raise Throttled(detail="Слишком много попыток. Подождите минуту.")


class ThrottledTokenObtainPairView(_ThrottledMessageMixin, TokenObtainPairView):
    throttle_classes = [LoginRateThrottle]


class ThrottledTokenRefreshView(_ThrottledMessageMixin, TokenRefreshView):
    throttle_classes = [RefreshRateThrottle]
