import { assistant } from "./assistant";
import { navigation } from "./navigation";
import { onboarding } from "./onboarding";

export const uk = {
  "errorBoundary.title": "Щось пішло не так",
  "errorBoundary.subtitle":
    "Можна спробувати повернути екран без перезавантаження або безпечно відновити застосунок. Сесія акаунта не видаляється.",
  "errorBoundary.action": "Перезавантажити застосунок",
  "errorBoundary.retry": "Спробувати ще раз",
  "errorBoundary.safeReset": "Безпечно відновити",
  "errorBoundary.home": "На головну",
  "errorBoundary.diagnostic": "Код діагностики",
  "errorBoundary.recoveryDetails": "Деталі збережено для відновлення",
  "errorBoundary.recovering": "Оновлюємо застосунок і повертаємо стабільний екран...",
  "errorBoundary.resetting": "Відновлюємо екран без виходу з акаунта...",
  "auth.forgotPassword": "Забули пароль?",
  "auth.showPassword": "Показати пароль",
  "auth.hidePassword": "Сховати пароль",
  "auth.notVerified": "Підтвердіть email кнопкою в листі перед входом.",
  "auth.confirmationRecoveryTitle": "Запросити лист підтвердження",
  "auth.confirmationRecoveryBody": "Введіть email акаунта, щоб отримати нове посилання. Також перевірте папку зі спамом. Для входу потрібно підтвердити email.",
  "auth.confirmationNotPending": "Для цього email немає незавершеного підтвердження. Перевірте адресу або поверніться до входу.",
  "auth.accountBanned": "Акаунт заблоковано адміністратором.",
  "auth.registrationNote":
    "Створіть акаунт і підтвердіть email кнопкою в листі. Далі помічник м'яко проведе коротке налаштування профілю.",
  "auth.registrationAssistantIntro":
    "Після підтвердження я запитаю 7 речей: ім'я, вік, стать, зріст, вагу і головну ціль.",
  "auth.checkingAvailability": "Перевіряємо доступність...",
  "auth.nameAvailable": "Ім'я вільне.",
  "auth.emailAvailable": "Email вільний.",
  "auth.nameInUse": "Це ім'я вже використовується.",
  "auth.availabilityUnavailable": "Не вдалося перевірити доступність. Спробуйте ще раз.",
  "auth.resend": "Надіслати ще раз",
  "auth.confirmationSent": "Ми надіслали посилання для підтвердження на {target}.",
  "auth.openConfirmationEmail": "Відкрийте лист і натисніть кнопку підтвердження email.",
  "auth.openMailbox": "Перейти в пошту",
  "auth.invalidConfirmationLink": "Недійсне або застаріле посилання підтвердження.",
  "auth.deliveryUnavailable":
    "Лист підтвердження не вдалося відправити. Спробуйте ще раз трохи пізніше або зверніться до підтримки.",
  "auth.verifyTitle": "Підтверджуємо email",
  "auth.verifyBody":
    "Зачекайте кілька секунд. Після підтвердження ми одразу відкриємо онбординг помічника.",
  "auth.verifySuccess": "Email підтверджено. Запускаємо помічника...",
  "auth.verifyGeneric": "Не вдалося підтвердити email. Спробуйте надіслати лист ще раз.",
  "auth.backToRegister": "Повернутися до реєстрації",
  "auth.forgotTitle": "Відновлення пароля",
  "auth.forgotSubtitle":
    "Введіть email акаунта, і ми підготуємо посилання для скидання пароля.",
  "auth.forgotSubmit": "Надіслати посилання",
  "auth.forgotSending": "Готую посилання...",
  "auth.forgotSuccess":
    "Якщо акаунт з таким email існує, ми надіслали посилання для скидання пароля.",
  "auth.backToLogin": "Повернутися до входу",
  "auth.forgotGenericError": "Не вдалося підготувати посилання.",
  "auth.resetDeliveryUnavailable":
    "Відновлення пароля через email тимчасово недоступне. Спробуйте пізніше.",
  "auth.resetTitle": "Новий пароль",
  "auth.resetSubtitle":
    "Встановіть новий пароль. Посилання для скидання одноразове і має обмежений час дії.",
  "auth.resetSubmit": "Зберегти новий пароль",
  "auth.resetSaving": "Зберігаю...",
  "auth.resetSuccess": "Пароль оновлено. Тепер можна увійти з новим паролем.",
  "auth.invalidResetToken": "Посилання для скидання недійсне або вже прострочене.",
  "auth.weakResetPassword":
    "Пароль має містити 8-10 символів, велику літеру та цифру. Спеціальні символи можна використовувати.",
  "auth.missingResetToken":
    "Тут немає reset-токена. Відкрийте сторінку з посилання з листа.",
  navigation: navigation.uk,
  onboarding: onboarding.uk,
  assistant: assistant.uk,
  language: {
    label: "Мова",
    current: "Українська",
    selectTitle: "Оберіть мову",
    selectBody: "Помічник і весь інтерфейс працюватимуть цією мовою.",
    add: "Додати мову",
    uk: "Українська",
    pl: "Polski",
    en: "English",
  },
  page: {
    food: {
      title: "Їжа",
      subtitle: "Пошук, штрихкод, швидке складання страви та історія харчування.",
    },
    recipes: {
      title: "Рецепти",
      subtitle: "Рецепти, холодильник і розумні рекомендації окремо від щоденника їжі.",
    },
    community: {
      title: "Спільнота",
      subtitle: "Досвід, прогрес і підтримка інших користувачів.",
    },
  },
} as const;
