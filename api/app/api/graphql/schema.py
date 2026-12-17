"""The GraphQL schema, assembled from one Query/Mutation class per area, with the safety limits."""

import logging
from collections.abc import Callable

import strawberry
from graphql import GraphQLError
from strawberry.extensions import (
    DisableIntrospection,
    MaskErrors,
    MaxAliasesLimiter,
    MaxTokensLimiter,
    QueryDepthLimiter,
    SchemaExtension,
)
from strawberry.types import ExecutionContext
from strawberry.utils.logging import StrawberryLogger

from app.api.graphql.admin import AdminMutation, AdminQuery
from app.api.graphql.analytics import AnalyticsQuery
from app.api.graphql.auth import AuthMutation, AuthQuery
from app.api.graphql.conferences import ConferenceMutation, ConferenceQuery
from app.api.graphql.extensions import CsrfProtection
from app.api.graphql.feedback import FeedbackMutation, FeedbackQuery
from app.api.graphql.profile import ProfileMutation, ProfileQuery
from app.api.graphql.questions import QuestionMutation, QuestionQuery
from app.api.graphql.registrations import RegistrationMutation, RegistrationQuery
from app.api.graphql.stats import PublicMutation, StatsQuery


@strawberry.type
class Query(
    AdminQuery,
    AnalyticsQuery,
    FeedbackQuery,
    QuestionQuery,
    ProfileQuery,
    StatsQuery,
    RegistrationQuery,
    ConferenceQuery,
    AuthQuery,
):
    pass


@strawberry.type
class Mutation(
    AdminMutation,
    FeedbackMutation,
    QuestionMutation,
    ProfileMutation,
    PublicMutation,
    RegistrationMutation,
    ConferenceMutation,
    AuthMutation,
):
    pass


def _is_internal(error: GraphQLError) -> bool:
    """An unexpected exception from our code or a database, whose text is not for the public. Mistakes in the
    request (and the CSRF refusal) are GraphQL errors and stay readable. The full error is still logged."""
    return error.original_error is not None and not isinstance(error.original_error, GraphQLError)


_refused_log = logging.getLogger("strawberry.execution")


class Schema(strawberry.Schema):
    """Logs a mistake in the request (unknown field, bad enum value, number too large) as one warning line, and
    keeps the full traceback for the unexpected errors, so those are easy to find."""

    def process_errors(self, errors: list[GraphQLError], execution_context: ExecutionContext | None = None) -> None:
        for error in errors:
            if _is_internal(error):
                StrawberryLogger.error(error, execution_context)
            else:
                _refused_log.warning("Request refused: %s", error.message)


def build_schema(production: bool) -> strawberry.Schema:
    # Factories, so each request gets fresh extension instances.
    extensions: list[Callable[[], SchemaExtension] | type[SchemaExtension]] = [
        CsrfProtection,
        lambda: QueryDepthLimiter(max_depth=10),
        lambda: MaxTokensLimiter(max_token_count=2000),
        lambda: MaxAliasesLimiter(max_alias_count=15),
        lambda: MaskErrors(
            should_mask_error=_is_internal, error_message="Something went wrong on our side. Try again."
        ),
    ]
    if production:
        extensions.append(DisableIntrospection)
    return Schema(query=Query, mutation=Mutation, extensions=extensions)
