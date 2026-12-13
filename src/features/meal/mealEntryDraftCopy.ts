import type { AppLanguage } from "@shared/types/i18n";

const copy = {
  uk: {
    save: "Зберегти чернетку", resume: "Продовжити чернетку", discard: "Видалити чернетку", title: "Чернетки записів",
    saved: "Чернетку збережено в акаунті. Її ще не враховано в раціоні.",
    restored: "Відновлено збережену чернетку. Раціон зміниться лише після застосування.",
    orphan: "Початковий запис видалено. Чернетка доступна для перегляду й видалення, але не додається до раціону.",
    failed: "Не вдалося підтвердити дію з чернеткою. Вона не видалена; спробуйте ще раз.",
  },
  pl: {
    save: "Zapisz szkic", resume: "Kontynuuj szkic", discard: "Usuń szkic", title: "Szkice wpisów",
    saved: "Szkic zapisany na koncie. Nie jest jeszcze częścią jadłospisu.",
    restored: "Przywrócono zapisany szkic. Jadłospis zmieni się dopiero po zastosowaniu.",
    orphan: "Pierwotny wpis usunięto. Szkic można obejrzeć i usunąć, ale nie jest dodawany do jadłospisu.",
    failed: "Nie udało się potwierdzić operacji. Szkic nie został usunięty; spróbuj ponownie.",
  },
  en: {
    save: "Save draft", resume: "Continue draft", discard: "Discard draft", title: "Entry drafts",
    saved: "Draft saved to your account. It is not counted as food intake yet.",
    restored: "Saved draft restored. Food intake changes only when you apply the edit.",
    orphan: "The original entry was deleted. You can view or discard this draft, but it is not added as food.",
    failed: "The draft action could not be confirmed. It has not been discarded; please retry.",
  },
} as const;
export const getMealEntryDraftCopy = (language: AppLanguage) => {
  if (language === "pl") return copy.pl;
  if (language === "en") return copy.en;
  return copy.uk;
};
