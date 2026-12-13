import type { AppLanguage } from "@shared/types/i18n";

const copy = {
  uk: {
    save: "Зберегти чернетку", resume: "Продовжити чернетку", discard: "Видалити чернетку", title: "Чернетки записів",
    saved: "Чернетку збережено в акаунті. Її ще не враховано в раціоні.",
    restored: "Відновлено збережену чернетку. Раціон зміниться лише після застосування.",
    orphan: "Початковий запис видалено. Чернетка доступна для перегляду й видалення, але не додається до раціону.",
    failed: "Не вдалося підтвердити дію з чернеткою. Вона не видалена; спробуйте ще раз.",
    limit: "Уже збережено 10 чернеток. Застосуйте або видаліть одну з них, щоб зберегти нову.",
    changed: "Запис або чернетку змінено. Ваші правки залишилися тут, збережену чернетку не видалено. Перевірте актуальний запис або видаліть застарілу чернетку.",
    intakeTitle: "Чернетки їжі", newAddition: "Новий продукт", entryEdit: "Редагування запису", opening: "Відкриваємо чернетку...",
    intakeRestored: "Відновлено чернетку нового продукту. До раціону її буде додано лише після підтвердження.",
    intakeChanged: "Чернетку змінено або вже використано. Перевірте актуальний щоденник; ваші введені дані залишилися тут.",
    intakeFailed: "Не вдалося підтвердити дію. Введені дані залишилися тут; повторіть спробу.",
  },
  pl: {
    save: "Zapisz szkic", resume: "Kontynuuj szkic", discard: "Usuń szkic", title: "Szkice wpisów",
    saved: "Szkic zapisany na koncie. Nie jest jeszcze częścią jadłospisu.",
    restored: "Przywrócono zapisany szkic. Jadłospis zmieni się dopiero po zastosowaniu.",
    orphan: "Pierwotny wpis usunięto. Szkic można obejrzeć i usunąć, ale nie jest dodawany do jadłospisu.",
    failed: "Nie udało się potwierdzić operacji. Szkic nie został usunięty; spróbuj ponownie.",
    limit: "Zapisano już 10 szkiców. Zastosuj lub usuń jeden z nich, aby zapisać kolejny.",
    changed: "Wpis lub szkic się zmienił. Twoje poprawki są nadal tutaj, a zapisany szkic nie został usunięty. Sprawdź aktualny wpis lub usuń nieaktualny szkic.",
    intakeTitle: "Szkice jedzenia", newAddition: "Nowy produkt", entryEdit: "Edycja wpisu", opening: "Otwieramy szkic...",
    intakeRestored: "Przywrócono szkic nowego produktu. Zostanie dodany do jadłospisu dopiero po potwierdzeniu.",
    intakeChanged: "Szkic zmieniono lub już wykorzystano. Sprawdź aktualny dziennik; wpisane dane są nadal tutaj.",
    intakeFailed: "Nie udało się potwierdzić operacji. Wpisane dane są nadal tutaj; spróbuj ponownie.",
  },
  en: {
    save: "Save draft", resume: "Continue draft", discard: "Discard draft", title: "Entry drafts",
    saved: "Draft saved to your account. It is not counted as food intake yet.",
    restored: "Saved draft restored. Food intake changes only when you apply the edit.",
    orphan: "The original entry was deleted. You can view or discard this draft, but it is not added as food.",
    failed: "The draft action could not be confirmed. It has not been discarded; please retry.",
    limit: "You already have 10 saved drafts. Apply or discard one before saving another.",
    changed: "The entry or draft changed. Your edits are still here and the saved draft has been kept. Check the current entry or discard the outdated draft.",
    intakeTitle: "Food drafts", newAddition: "New product", entryEdit: "Entry edit", opening: "Opening draft...",
    intakeRestored: "New product draft restored. It is added as food only after you confirm.",
    intakeChanged: "The draft changed or was already used. Check the current diary; your inputs are still here.",
    intakeFailed: "The action could not be confirmed. Your inputs are still here; please retry.",
  },
} as const;
export const getMealEntryDraftCopy = (language: AppLanguage) => {
  if (language === "pl") return copy.pl;
  if (language === "en") return copy.en;
  return copy.uk;
};
