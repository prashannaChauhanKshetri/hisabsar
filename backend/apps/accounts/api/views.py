"""Auth endpoints: login, who am I, logout (frontend/src/features/auth uses the generated hooks)."""

from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.problems import ProblemError, problem_drf_response
from apps.core.schema import problems

from .. import services
from ..models import Membership
from ..permissions import IsMember, membership_of
from .serializers import LoginSerializer, SessionSerializer


def session_payload(membership: Membership) -> dict[str, object]:
    return SessionSerializer(
        {
            "user": membership.user,
            "tenant": membership.tenant,
            "permissions": membership.role.permissions,
        }
    ).data


class LoginView(APIView):
    permission_classes = (AllowAny,)  # it is the way in

    @extend_schema(
        operation_id="authLogin",
        tags=["auth"],
        summary="Log in to this shop with email and password. Sets the session cookie.",
        request=LoginSerializer,
        responses={200: SessionSerializer, **problems(400, 401, 403, 404, 429)},
    )
    def post(self, request: Request) -> Response:
        # DRF checks CSRF only for already-logged-in users. Login is checked too, against "login
        # CSRF" (a hostile page logging the victim into the attacker's account). GET /auth/me,
        # which the app always calls first, sets the csrftoken cookie.
        SessionAuthentication().enforce_csrf(request)
        data = LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            membership = services.log_in(
                request._request,  # django-axes and login() need the Django request
                tenant=request.tenant,  # type: ignore[attr-defined]
                email=data.validated_data["email"],
                password=data.validated_data["password"],
            )
        except ProblemError as exc:
            # Returned, not raised: raising rolls the request's transaction back, which would also
            # erase django-axes' record of this failed attempt, and the lockout would never trigger.
            return problem_drf_response(exc)
        return Response(session_payload(membership))


# On dispatch, not get: DRF checks permissions inside dispatch, so a logged-out request never
# reaches get(), and that is exactly the visitor who needs the CSRF cookie before logging in.
@method_decorator(ensure_csrf_cookie, name="dispatch")
class MeView(APIView):
    permission_classes = (IsMember,)

    @extend_schema(
        operation_id="authMe",
        tags=["auth"],
        summary="The logged-in user, their shop and their permission codes.",
        responses={200: SessionSerializer, **problems(401, 404)},
    )
    def get(self, request: Request) -> Response:
        membership = membership_of(request)
        assert membership is not None  # noqa: S101 (IsMember guarantees it)
        return Response(session_payload(membership))


class LogoutView(APIView):
    permission_classes = (AllowAny,)  # logging out twice is fine

    @extend_schema(
        operation_id="authLogout",
        tags=["auth"],
        summary="End the session on this device.",
        request=None,
        responses={204: OpenApiResponse(description="Logged out (also when already logged out).")},
    )
    def post(self, request: Request) -> Response:
        services.log_out(request._request, tenant=request.tenant)  # type: ignore[attr-defined]
        return Response(status=status.HTTP_204_NO_CONTENT)


class LogoutEverywhereView(APIView):
    permission_classes = (IsMember,)  # each person, for their own sessions (Q23)

    @extend_schema(
        operation_id="authLogoutEverywhere",
        tags=["auth"],
        summary="End every session of the logged-in user, on every device, this one too.",
        request=None,
        responses={
            204: OpenApiResponse(description="Logged out everywhere."),
            **problems(401, 403),
        },
    )
    def post(self, request: Request) -> Response:
        services.log_out_everywhere(request._request, tenant=request.tenant)  # type: ignore[attr-defined]
        return Response(status=status.HTTP_204_NO_CONTENT)
