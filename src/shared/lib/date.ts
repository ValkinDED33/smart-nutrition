import type { AppLanguage } from "../types/i18n";

const localeByLanguage: Record<AppLanguage, string> = {
  uk: "uk-UA",
  pl: "pl-PL",
  en: "en-US",
};

const getLocaleByLanguage = (language: AppLanguage) => {
  switch (language) {
    case "uk":
      return localeByLanguage.uk;
    case "pl":
      return localeByLanguage.pl;
    case "en":
      return localeByLanguage.en;
    default:
      return localeByLanguage.en;
  }
};

const pad = (value: number) => String(value).padStart(2, "0");

export const formatDateTime = (value: string, language: AppLanguage) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(getLocaleByLanguage(language), { dateStyle: "medium", timeStyle: "short" })
    : "";
};

export const getLocalDateKey = (value: Date | string | number) => {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const parseLocalDateKey = (dateKey: string) => {
  const [yearPart, monthPart, dayPart] = dateKey.split("-");
  const year = Number(yearPart ?? 1970);
  const month = Number(monthPart ?? 1);
  const day = Number(dayPart ?? 1);

  return new Date(year, month - 1, day);
};

export const formatLocalDateKey = (
  dateKey: string,
  language: AppLanguage,
  options: Intl.DateTimeFormatOptions
) => parseLocalDateKey(dateKey).toLocaleDateString(getLocaleByLanguage(language), options);

export const addDays = (date: Date, days: number) => {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
};
