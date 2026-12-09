from django.urls import path

from . import views

urlpatterns = [
    path("cash/push", views.CashPushView.as_view(), name="cash-push"),
    path("cash/day", views.CashDayView.as_view(), name="cash-day"),
    path("cash/days", views.CashDaysView.as_view(), name="cash-days"),
    path("cash/days/<uuid:day_id>", views.CashDayDetailView.as_view(), name="cash-day-detail"),
    path("cash/days/<uuid:day_id>/close", views.CashCloseView.as_view(), name="cash-close"),
    path("cash/book", views.CashBookView.as_view(), name="cash-book"),
    path("cash/book:export", views.CashBookExportView.as_view(), name="cash-book-export"),
    path("cash/book/<uuid:day_id>", views.CashBookDayView.as_view(), name="cash-book-day"),
    path("expenses", views.ExpensesView.as_view(), name="expenses"),
    path("expenses:export", views.ExpensesExportView.as_view(), name="expenses-export"),
    path(
        "expenses/<uuid:expense_id>/reverse",
        views.ExpenseReverseView.as_view(),
        name="expense-reverse",
    ),
]
