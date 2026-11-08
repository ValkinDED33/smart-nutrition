import type { AppLanguage } from "@shared/types/i18n";
import { CommunityRequestError } from "@shared/api/community";

const copy = {
  uk: {
    title: "Спільнота", dialogs: "Діалоги", people: "Люди", requests: "Запити", profile: "Публічний профіль",
    name: "Публічне ім’я", handle: "Нік", discoverable: "Показувати мене в пошуку", save: "Зберегти", cancel: "Скасувати",
    search: "Ім’я або нік", searchAction: "Знайти", searchHint: "Щонайменше 3 символи", noPeople: "Нікого не знайдено",
    noDialogs: "Діалогів поки немає", noRequests: "Нових запитів немає", select: "Оберіть діалог", add: "Додати",
    incoming: "Вхідний запит", outgoing: "Запит надіслано", accept: "Прийняти", decline: "Відхилити", pending: "Очікує відповіді",
    blocked: "Листування недоступне", unblock: "Розблокувати", block: "Заблокувати", disconnect: "Видалити контакт",
    removed: "Видалений учасник", more: "Ще", back: "Назад", actions: "Дії", retry: "Повторити", refresh: "Оновити",
    message: "Повідомлення", send: "Надіслати", sending: "Надсилається", failed: "Не вдалося надіслати", discard: "Скасувати спробу",
    sent: "Надіслано", read: "Прочитано", deleted: "Повідомлення видалено", older: "Попередні повідомлення", latest: "До останнього повідомлення",
    report: "Поскаржитися", reason: "Причина скарги", reportSaved: "Скаргу збережено", confirm: "Підтвердити",
    confirmBlock: "Заблокувати цього учасника?", confirmDisconnect: "Видалити контакт?", noMessages: "Повідомлень поки немає",
    unavailable: "Повідомлення поки недоступні", loading: "Завантаження", saveFailed: "Не вдалося виконати дію. Спробуйте ще раз.",
    forbidden: "Дію більше не дозволено. Оновіть діалог.", missing: "Учасник або запис більше недоступний.",
    handleTaken: "Цей нік уже зайнятий.", invalid: "Перевірте введені дані.", limited: "Забагато запитів. Зачекайте хвилину.",
    login: "Увійдіть повторно.", archive: "Особистий архів", archiveNotice: "Ці записи не надсилалися іншим учасникам.",
    emptyArchive: "Архів порожній", archiveMessages: "Старі повідомлення", archivePosts: "Старі публікації", createProfile: "Заповніть публічний профіль",
    learning: "Навчання",
    archiveAll: "Усі записи", archiveCategory: "Записи", archiveContacts: "Контакти", archiveComments: "Коментарі",
    archiveProgress: "Історія прогресу", archiveReports: "Скарги", archiveDownload: "Завантажити повний архів",
  },
  pl: {
    title: "Społeczność", dialogs: "Rozmowy", people: "Osoby", requests: "Zaproszenia", profile: "Profil publiczny",
    name: "Publiczna nazwa", handle: "Nick", discoverable: "Pokazuj mnie w wyszukiwarce", save: "Zapisz", cancel: "Anuluj",
    search: "Nazwa lub nick", searchAction: "Szukaj", searchHint: "Co najmniej 3 znaki", noPeople: "Nie znaleziono osób",
    noDialogs: "Nie masz jeszcze rozmów", noRequests: "Brak nowych zaproszeń", select: "Wybierz rozmowę", add: "Dodaj",
    incoming: "Nowe zaproszenie", outgoing: "Zaproszenie wysłane", accept: "Akceptuj", decline: "Odrzuć", pending: "Oczekuje na odpowiedź",
    blocked: "Rozmowa niedostępna", unblock: "Odblokuj", block: "Zablokuj", disconnect: "Usuń kontakt",
    removed: "Usunięty uczestnik", more: "Więcej", back: "Wstecz", actions: "Działania", retry: "Ponów", refresh: "Odśwież",
    message: "Wiadomość", send: "Wyślij", sending: "Wysyłanie", failed: "Nie udało się wysłać", discard: "Anuluj próbę",
    sent: "Wysłano", read: "Odczytano", deleted: "Wiadomość usunięta", older: "Starsze wiadomości", latest: "Do ostatniej wiadomości",
    report: "Zgłoś", reason: "Powód zgłoszenia", reportSaved: "Zgłoszenie zapisane", confirm: "Potwierdź",
    confirmBlock: "Zablokować tę osobę?", confirmDisconnect: "Usunąć kontakt?", noMessages: "Nie ma jeszcze wiadomości",
    unavailable: "Wiadomości są na razie niedostępne", loading: "Ładowanie", saveFailed: "Nie udało się wykonać działania. Spróbuj ponownie.",
    forbidden: "Działanie nie jest już dozwolone. Odśwież rozmowę.", missing: "Osoba lub wpis nie jest już dostępny.",
    handleTaken: "Ten nick jest już zajęty.", invalid: "Sprawdź wprowadzone dane.", limited: "Zbyt wiele żądań. Poczekaj minutę.",
    login: "Zaloguj się ponownie.", archive: "Archiwum osobiste", archiveNotice: "Te wpisy nie zostały wysłane innym uczestnikom.",
    emptyArchive: "Archiwum jest puste", archiveMessages: "Stare wiadomości", archivePosts: "Stare wpisy", createProfile: "Uzupełnij profil publiczny",
    learning: "Nauka",
    archiveAll: "Wszystkie wpisy", archiveCategory: "Wpisy", archiveContacts: "Kontakty", archiveComments: "Komentarze",
    archiveProgress: "Historia postępów", archiveReports: "Zgłoszenia", archiveDownload: "Pobierz pełne archiwum",
  },
  en: {
    title: "Community", dialogs: "Chats", people: "People", requests: "Requests", profile: "Public profile",
    name: "Public name", handle: "Handle", discoverable: "Show me in search", save: "Save", cancel: "Cancel",
    search: "Name or handle", searchAction: "Search", searchHint: "At least 3 characters", noPeople: "No people found",
    noDialogs: "No conversations yet", noRequests: "No new requests", select: "Select a conversation", add: "Add",
    incoming: "Incoming request", outgoing: "Request sent", accept: "Accept", decline: "Decline", pending: "Awaiting reply",
    blocked: "Messaging unavailable", unblock: "Unblock", block: "Block", disconnect: "Remove contact",
    removed: "Deleted participant", more: "More", back: "Back", actions: "Actions", retry: "Retry", refresh: "Refresh",
    message: "Message", send: "Send", sending: "Sending", failed: "Could not send", discard: "Discard attempt",
    sent: "Sent", read: "Read", deleted: "Message deleted", older: "Older messages", latest: "To latest message",
    report: "Report", reason: "Report reason", reportSaved: "Report saved", confirm: "Confirm",
    confirmBlock: "Block this participant?", confirmDisconnect: "Remove contact?", noMessages: "No messages yet",
    unavailable: "Messaging is not available yet", loading: "Loading", saveFailed: "Could not complete the action. Please try again.",
    forbidden: "This action is no longer allowed. Refresh the conversation.", missing: "This participant or item is no longer available.",
    handleTaken: "This handle is already taken.", invalid: "Check the entered details.", limited: "Too many requests. Wait a minute.",
    login: "Sign in again.", archive: "Personal archive", archiveNotice: "These records were not sent to other participants.",
    emptyArchive: "The archive is empty", archiveMessages: "Old messages", archivePosts: "Old posts", createProfile: "Complete your public profile",
    learning: "Learning",
    archiveAll: "All records", archiveCategory: "Records", archiveContacts: "Contacts", archiveComments: "Comments",
    archiveProgress: "Progress history", archiveReports: "Reports", archiveDownload: "Download full archive",
  },
} as const;

export const getCommunityDirectCopy = (language: AppLanguage) => copy[language === "pl" || language === "en" ? language : "uk"];
export type CommunityDirectCopy = ReturnType<typeof getCommunityDirectCopy>;

export const communityErrorCopy = (error: unknown, labels: CommunityDirectCopy) => {
  if (!(error instanceof CommunityRequestError)) return labels.saveFailed;
  if (error.code === "COMMUNITY_HANDLE_TAKEN") return labels.handleTaken;
  if (error.status === 401) return labels.login;
  if (error.status === 403) return labels.forbidden;
  if (error.status === 404) return labels.missing;
  if (error.status === 429) return labels.limited;
  if (error.status === 400) return labels.invalid;
  return labels.saveFailed;
};
