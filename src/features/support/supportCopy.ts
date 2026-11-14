import { SupportApiError } from "@shared/api/support";
import type { AppLanguage } from "@shared/types/i18n";
import { supportCategories, type SupportTicketDraft } from "@shared/types/support";

const uk = {
  title: "Технічна підтримка", intro: "Потрібна допомога або знайшли помилку? Напишіть нам.",
  write: "Написати в підтримку", mine: "Мої звернення", admin: "Підтримка", category: "Тип звернення",
  subject: "Тема", message: "Повідомлення", send: "Надіслати", sending: "Надсилаємо…",
  success: "Звернення надіслано. Ми відповімо тут, щойно його опрацюємо.",
  replySent: "Відповідь надіслано.", statusSaved: "Статус оновлено.", close: "Закрити", back: "Назад",
  refresh: "Оновити", more: "Показати ще", older: "Попередні повідомлення", empty: "Звернень поки немає.",
  loading: "Завантажуємо звернення…", reply: "Ваша відповідь", support: "Підтримка", you: "Користувач",
  unread: "Непрочитана відповідь", adminUnread: "Нове повідомлення користувача", created: "Створено",
  updated: "Оновлено", lastReply: "Остання відповідь", noReply: "Ще немає", status: "Статус",
  all: "Усі", search: "Пошук за темою, номером, іменем або email", apply: "Застосувати",
  closed: "Звернення закрито. Якщо потрібна допомога, створіть нове.",
  subjectError: "Тема має містити від 1 до 120 символів.", messageError: "Повідомлення має містити від 10 до 4000 символів.",
  categoryError: "Оберіть тип звернення.", genericError: "Не вдалося завантажити або зберегти звернення. Спробуйте ще раз.",
  unavailable: "Підтримка тимчасово недоступна. Ваш текст не втрачено, спробуйте ще раз.",
  unauthorized: "Увійдіть в акаунт знову.", forbidden: "Немає доступу до цього звернення.",
  notFound: "Звернення недоступне або видалене.", limited: "Забагато запитів. Зачекайте хвилину та спробуйте ще раз.",
  conflict: "Цей запит уже змінено. Оновіть звернення перед повторною відправкою.",
  validation: "Перевірте тип звернення, тему й довжину повідомлення.", language: "Мова", userId: "ID користувача",
  name: "Ім’я", email: "Email", source: "Сторінка", browser: "Браузер", platform: "Пристрій / ОС", screen: "Екран",
  categories: { bug: "Помилка", account: "Акаунт", ai: "AI-помічник", nutrition: "Харчування", payment: "Оплата", suggestion: "Пропозиція", other: "Інше" },
  statuses: { new: "Нове", in_progress: "В роботі", waiting_for_user: "Очікуємо відповідь", resolved: "Вирішено", closed: "Закрито" },
};
const pl: typeof uk = {
  title: "Pomoc techniczna", intro: "Potrzebujesz pomocy lub znalazłeś błąd? Napisz do nas.",
  write: "Napisz do pomocy", mine: "Moje zgłoszenia", admin: "Wsparcie", category: "Typ zgłoszenia",
  subject: "Temat", message: "Wiadomość", send: "Wyślij", sending: "Wysyłanie…",
  success: "Zgłoszenie zostało wysłane. Odpowiemy tutaj, gdy tylko je sprawdzimy.",
  replySent: "Odpowiedź została wysłana.", statusSaved: "Status został zaktualizowany.", close: "Zamknij", back: "Wstecz",
  refresh: "Odśwież", more: "Pokaż więcej", older: "Poprzednie wiadomości", empty: "Nie masz jeszcze zgłoszeń.",
  loading: "Wczytujemy zgłoszenia…", reply: "Twoja odpowiedź", support: "Wsparcie", you: "Użytkownik",
  unread: "Nieprzeczytana odpowiedź", adminUnread: "Nowa wiadomość użytkownika", created: "Utworzono",
  updated: "Zaktualizowano", lastReply: "Ostatnia odpowiedź", noReply: "Jeszcze brak", status: "Status",
  all: "Wszystkie", search: "Szukaj po temacie, numerze, nazwie lub emailu", apply: "Zastosuj",
  closed: "Zgłoszenie jest zamknięte. Jeśli potrzebujesz pomocy, utwórz nowe.",
  subjectError: "Temat musi mieć od 1 do 120 znaków.", messageError: "Wiadomość musi mieć od 10 do 4000 znaków.",
  categoryError: "Wybierz typ zgłoszenia.", genericError: "Nie udało się wczytać lub zapisać zgłoszenia. Spróbuj ponownie.",
  unavailable: "Pomoc jest chwilowo niedostępna. Twój tekst nie został utracony. Spróbuj ponownie.",
  unauthorized: "Zaloguj się ponownie.", forbidden: "Nie masz dostępu do tego zgłoszenia.",
  notFound: "Zgłoszenie jest niedostępne lub zostało usunięte.", limited: "Zbyt wiele żądań. Poczekaj minutę i spróbuj ponownie.",
  conflict: "To żądanie zostało już zmienione. Odśwież zgłoszenie przed ponownym wysłaniem.",
  validation: "Sprawdź typ zgłoszenia, temat i długość wiadomości.", language: "Język", userId: "ID użytkownika",
  name: "Imię", email: "Email", source: "Strona", browser: "Przeglądarka", platform: "Urządzenie / system", screen: "Ekran",
  categories: { bug: "Błąd", account: "Konto", ai: "Asystent AI", nutrition: "Żywienie", payment: "Płatności", suggestion: "Sugestia", other: "Inne" },
  statuses: { new: "Nowe", in_progress: "W trakcie", waiting_for_user: "Oczekuje na odpowiedź", resolved: "Rozwiązane", closed: "Zamknięte" },
};
export type SupportCopy = typeof uk;
export const getSupportLanguage = (language: AppLanguage) => language === "pl" ? "pl" : "uk";
export const getSupportCopy = (language: AppLanguage): SupportCopy => language === "pl" ? pl : uk;
export const supportDate = (value: string | null, language: AppLanguage) => value
  ? new Date(value).toLocaleString(language === "pl" ? "pl-PL" : "uk-UA", { dateStyle: "short", timeStyle: "short" }) : "—";
export const validateSupportDraft = (draft: SupportTicketDraft, copy: SupportCopy) => ({
  category: supportCategories.includes(draft.category) ? "" : copy.categoryError,
  subject: draft.subject.trim().length < 1 || draft.subject.trim().length > 120 ? copy.subjectError : "",
  message: draft.message.trim().length < 10 || draft.message.trim().length > 4000 ? copy.messageError : "",
});
export const supportError = (error: unknown, copy: SupportCopy) => {
  if (!(error instanceof SupportApiError)) return copy.genericError;
  if (error.status === 401) return copy.unauthorized;
  if (error.status === 403) return copy.forbidden;
  if (error.status === 404) return copy.notFound;
  if (error.status === 429) return copy.limited;
  if (error.code === "SUPPORT_CLOSED") return copy.closed;
  if (error.code === "SUPPORT_CONFLICT") return copy.conflict;
  if (error.status === 400) return copy.validation;
  return copy.unavailable;
};
