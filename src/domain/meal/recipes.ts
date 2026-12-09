import { productCatalog } from "./productCatalog";
import type { Recipe } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import { calculateMealTotalNutrients } from "./nutrients";

const legacyProductIds: Record<string, string> = {
  "manual-chicken": "manual-chicken-breast",
  "manual-turkey": "manual-turkey-breast",
  "manual-cheese": "manual-hard-cheese",
  "manual-nuts": "manual-almonds",
};

const getCanonicalProductId = (id: string) =>
  Object.entries(legacyProductIds).find(([legacyId]) => legacyId === id)?.[1] ?? id;

const requireProduct = (id: string): Product => {
  const normalizedId = getCanonicalProductId(id);
  const product = productCatalog.find((item) => item.id === normalizedId);

  if (!product) {
    throw new Error(`Missing product for recipe: ${id}`);
  }

  return product;
};

const recipeDefinitions: Omit<Recipe, "calories" | "protein" | "fat" | "carbs">[] = [
  {
    id: "recipe-breakfast-bowl",
    title: "Протеїнова вівсянка з бананом",
    mealType: "breakfast",
    description:
      "Ситний солодкий сніданок з повільними вуглеводами та білком.",
    textByLanguage: {
      pl: {
        title: "Białkowa owsianka z bananem",
        description: "Sycące, słodkie śniadanie z węglowodanami złożonymi i białkiem.",
        steps: [
          "Zalej płatki owsiane gorącą wodą lub mlekiem.",
          "Dodaj jogurt i pokrojonego banana.",
          "Wymieszaj i odstaw na 3-4 minuty.",
        ],
      },
      en: {
        title: "Protein oatmeal with banana",
        description: "A filling, sweet breakfast with slow-release carbohydrates and protein.",
        steps: [
          "Pour hot water or milk over the oats.",
          "Add the yogurt and sliced banana.",
          "Stir and leave to stand for 3-4 minutes.",
        ],
      },
    },
    ingredients: [
      { product: requireProduct("manual-oats"), quantity: 60 },
      { product: requireProduct("manual-greek-yogurt"), quantity: 180 },
      { product: requireProduct("manual-banana"), quantity: 80 },
    ],
    steps: [
      "Залий вівсянку гарячою водою або молоком.",
      "Додай йогурт і нарізаний банан.",
      "Перемішай та дай настоятися 3-4 хвилини.",
    ],
  },
  {
    id: "recipe-lunch-bowl",
    title: "Боул з куркою, рисом і томатами",
    mealType: "lunch",
    description:
      "Класичний фіт-обід для стабільної енергії всередині дня.",
    textByLanguage: {
      pl: {
        title: "Bowl z kurczakiem, ryżem i pomidorami",
        description: "Klasyczny, zbilansowany obiad zapewniający stabilną energię w ciągu dnia.",
        steps: [
          "Usmaż lub upiecz pierś z kurczaka bez nadmiaru oleju.",
          "Dodaj ugotowany ryż.",
          "Podawaj ze świeżymi pomidorami i ogórkiem.",
        ],
      },
      en: {
        title: "Chicken, rice and tomato bowl",
        description: "A classic balanced lunch for steady energy during the day.",
        steps: [
          "Pan-fry or bake the chicken breast without excess oil.",
          "Add the cooked rice.",
          "Serve with fresh tomatoes and cucumber.",
        ],
      },
    },
    ingredients: [
      { product: requireProduct("manual-chicken"), quantity: 160 },
      { product: requireProduct("manual-rice"), quantity: 180 },
      { product: requireProduct("manual-tomato"), quantity: 120 },
      { product: requireProduct("manual-cucumber"), quantity: 120 },
    ],
    steps: [
      "Підсмаж або запікай куряче філе без зайвої олії.",
      "Додай відварений рис.",
      "Подавай зі свіжими томатами та огірком.",
    ],
  },
  {
    id: "recipe-dinner-salmon",
    title: "Лосось з авокадо і салатом",
    mealType: "dinner",
    description:
      "Легка вечеря з корисними жирами та хорошим насиченням.",
    textByLanguage: {
      pl: {
        title: "Łosoś z awokado i sałatką",
        description: "Lekka, sycąca kolacja ze zdrowymi tłuszczami.",
        steps: [
          "Upiecz łososia do pełnej gotowości.",
          "Pokrój warzywa i awokado.",
          "Podawaj rybę z sałatką bez ciężkich sosów.",
        ],
      },
      en: {
        title: "Salmon with avocado and salad",
        description: "A light, satisfying dinner with healthy fats.",
        steps: [
          "Bake the salmon until cooked through.",
          "Chop the vegetables and avocado.",
          "Serve the fish with salad, without heavy sauces.",
        ],
      },
    },
    ingredients: [
      { product: requireProduct("manual-salmon"), quantity: 150 },
      { product: requireProduct("manual-avocado"), quantity: 70 },
      { product: requireProduct("manual-tomato"), quantity: 120 },
      { product: requireProduct("manual-cucumber"), quantity: 120 },
    ],
    steps: [
      "Запікай лосось до готовності.",
      "Наріж овочі та авокадо.",
      "Подавай рибу з салатом без важких соусів.",
    ],
  },
  {
    id: "recipe-snack-curd",
    title: "Перекус з кисломолочним сиром і яблуком",
    mealType: "snack",
    description:
      "Швидкий білковий перекус між основними прийомами їжі.",
    textByLanguage: {
      pl: {
        title: "Przekąska z twarogiem i jabłkiem",
        description: "Szybka białkowa przekąska między głównymi posiłkami.",
        steps: [
          "Przełóż twaróg do miski.",
          "Dodaj kawałki jabłka.",
          "Przed podaniem posyp migdałami.",
        ],
      },
      en: {
        title: "Cottage cheese and apple snack",
        description: "A quick protein snack between main meals.",
        steps: [
          "Place the cottage cheese in a bowl.",
          "Add the apple pieces.",
          "Sprinkle with almonds before serving.",
        ],
      },
    },
    ingredients: [
      { product: requireProduct("manual-cottage-cheese"), quantity: 180 },
      { product: requireProduct("manual-apple"), quantity: 120 },
      { product: requireProduct("manual-nuts"), quantity: 15 },
    ],
    steps: [
      "Виклади сир у миску.",
      "Додай шматочки яблука.",
      "Посип мигдалем перед подачею.",
    ],
  },
];

export const recipes: Recipe[] = recipeDefinitions.map((recipe) => {
  const { calories, protein, fat, carbs } = calculateMealTotalNutrients(recipe.ingredients);
  return { ...recipe, calories, protein, fat, carbs };
});
