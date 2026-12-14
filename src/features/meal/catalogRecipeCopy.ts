import type { AppLanguage } from "@shared/types/i18n";

const copy = {
  uk: {
    shared: "Спільні рецепти", own: "Мої публікації", moderation: "Рецепти на перевірці", share: "Публікація рецепта",
    title: "Назва страви", description: "Опис", steps: "Кроки приготування", ingredients: "Склад і кількість", ingredientCount: "Інгредієнти",
    submit: "Надіслати на модерацію", privateFirst: "Страва залишиться у вашій бібліотеці. Публікація стане доступною всім лише після схвалення.",
    pending: "На перевірці", approved: "Схвалено", rejected: "Відхилено", withdrawn: "Публікацію відкликано",
    older: "Попередня схвалена версія залишається доступною іншим користувачам.",
    error: "Не вдалося підтвердити дію. Спробуйте ще раз.", conflict: "Стан публікації змінився. Оновіть стан перед повторним надсиланням.",
    refresh: "Оновити стан", retry: "Повторити", loading: "Завантажую рецепти…", empty: "Публікацій поки немає.", more: "Ще рецепти",
    search: "Пошук спільних рецептів", save: "Зберегти собі", saved: "Є у моїх стравах", edit: "Редагувати публікацію",
    withdraw: "Відкликати публікацію", withdrawBody: "Рецепт зникне зі спільного каталогу. Особисті копії та записи їжі залишаться.",
    cancel: "Скасувати", close: "Закрити", approve: "Схвалити рецепт", reject: "Відхилити рецепт", reason: "Причина відхилення",
    done: "Дію підтверджено.", detail: "Склад і приготування", saving: "Зберігаю…",
  },
  pl: {
    shared: "Wspólne przepisy", own: "Moje publikacje", moderation: "Przepisy do sprawdzenia", share: "Publikacja przepisu",
    title: "Nazwa dania", description: "Opis", steps: "Kroki przygotowania", ingredients: "Składniki i ilości", ingredientCount: "Składniki",
    submit: "Wyślij do moderacji", privateFirst: "Danie pozostanie w Twojej bibliotece. Publikacja będzie dostępna dla wszystkich dopiero po zatwierdzeniu.",
    pending: "W moderacji", approved: "Zatwierdzono", rejected: "Odrzucono", withdrawn: "Publikacja wycofana",
    older: "Poprzednia zatwierdzona wersja pozostaje dostępna dla innych użytkowników.",
    error: "Nie udało się potwierdzić działania. Spróbuj ponownie.", conflict: "Stan publikacji się zmienił. Odśwież go przed ponownym wysłaniem.",
    refresh: "Odśwież stan", retry: "Ponów", loading: "Wczytuję przepisy…", empty: "Nie ma jeszcze publikacji.", more: "Więcej przepisów",
    search: "Szukaj wspólnych przepisów", save: "Zapisz u siebie", saved: "Jest w moich daniach", edit: "Edytuj publikację",
    withdraw: "Wycofaj publikację", withdrawBody: "Przepis zniknie ze wspólnego katalogu. Osobiste kopie i wpisy w dzienniku pozostaną.",
    cancel: "Anuluj", close: "Zamknij", approve: "Zatwierdź przepis", reject: "Odrzuć przepis", reason: "Powód odrzucenia",
    done: "Działanie potwierdzone.", detail: "Składniki i przygotowanie", saving: "Zapisuję…",
  },
  en: {
    shared: "Shared recipes", own: "My publications", moderation: "Recipes awaiting review", share: "Recipe publication",
    title: "Dish name", description: "Description", steps: "Preparation steps", ingredients: "Ingredients and amounts", ingredientCount: "Ingredients",
    submit: "Submit for review", privateFirst: "The dish stays in your library. The publication becomes available to everyone only after approval.",
    pending: "Awaiting review", approved: "Approved", rejected: "Rejected", withdrawn: "Publication withdrawn",
    older: "The previous approved version remains available to other users.",
    error: "The action could not be confirmed. Please try again.", conflict: "The publication changed. Refresh its state before submitting again.",
    refresh: "Refresh state", retry: "Retry", loading: "Loading recipes…", empty: "No publications yet.", more: "More recipes",
    search: "Search shared recipes", save: "Save to my dishes", saved: "In my dishes", edit: "Edit publication",
    withdraw: "Withdraw publication", withdrawBody: "The recipe will leave the shared catalog. Personal copies and diary entries will remain.",
    cancel: "Cancel", close: "Close", approve: "Approve recipe", reject: "Reject recipe", reason: "Rejection reason",
    done: "Action confirmed.", detail: "Ingredients and preparation", saving: "Saving…",
  },
} as const;
export const getCatalogRecipeCopy = (language: AppLanguage) => language === "uk" ? copy.uk : language === "pl" ? copy.pl : copy.en;
