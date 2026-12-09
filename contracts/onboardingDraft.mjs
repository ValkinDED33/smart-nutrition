const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const choices = {
  gender: ["male", "female"], goal: ["cut", "maintain", "bulk"],
  personality: ["supportive", "strict", "energetic", "calm", "scientific"],
  womenHealthMode: ["none", "trying_to_conceive", "pregnant", "postpartum"],
  mainFriction: ["unknown", "emotional_eating", "chaotic_schedule", "evening_snacking", "low_energy", "social_pressure"],
  motivationStyle: ["gentle", "direct", "energetic"],
  assistantAvatar: ["robot", "robot_minimal", "robot_neon", "robot_nature", "robot_solar", "robot_luna", "robot_orion", "robot_nova", "robot_iris", "robot_cosmos", "robot_crystal", "robot_cyber", "robot_flame", "robot_hologram", "cat", "dog", "shiba", "fox", "panda", "owl", "human", "capybara", "dragon", "baby_dragon", "raccoon", "corgi", "wolf", "tiger", "bear", "rabbit", "chameleon", "lion", "otter", "hedgehog", "koala", "deer", "turtle", "axolotl", "phoenix", "forest_spirit", "cosmic_beast"],
};
const eyes = ["unknown", "brown", "blue", "green", "gray", "hazel", "amber", "other"];
const zodiac = ["unknown", "aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces"];
const chinese = ["unknown", "rat", "ox", "tiger", "rabbit", "dragon", "snake", "horse", "goat", "monkey", "rooster", "dog", "pig"];
for (const key of ["motherEyeColor", "partnerEyeColor"]) choices[key] = eyes;
for (const key of ["motherZodiac", "fatherZodiac"]) choices[key] = zodiac;
for (const key of ["motherChineseZodiac", "fatherChineseZodiac"]) choices[key] = chinese;
const strings = { assistantName: 32, name: 60, womenHealthNotes: 220, primaryGoalNote: 180, supportNote: 220 };
const numbers = { age: [10, 120], height: [120, 250], weight: [30, 300], pregnancyWeek: [1, 42], pregnancyDay: [0, 6] };
const arrays = { selectedGoals: ["cut", "maintain", "bulk", "healthy"], mainFrictions: choices.mainFriction.filter((item) => item !== "unknown"), motivationStyles: choices.motivationStyle };
export const onboardingDraftSteps = ["choice", "assistant", "name", "age", "gender", "women-health", "height", "goal", "weight", "friction", "motivation", "finish"];

export const normalizeOnboardingDraftAnswers = (value) => {
  if (!record(value)) return {};
  const result = {};
  for (const [key, limit] of Object.entries(strings)) if (typeof value[key] === "string") result[key] = value[key].slice(0, limit);
  for (const [key, allowed] of Object.entries(choices)) if (allowed.includes(value[key])) result[key] = value[key];
  for (const [key, [min, max]] of Object.entries(numbers)) {
    const number = value[key];
    if (number === null && key.startsWith("pregnancy")) result[key] = null;
    else if (typeof number === "number" && Number.isFinite(number) && number >= min && number <= max && (key === "weight" || Number.isInteger(number))) result[key] = number;
  }
  for (const [key, allowed] of Object.entries(arrays)) if (Array.isArray(value[key])) result[key] = [...new Set(value[key].filter((item) => allowed.includes(item)))];
  for (const key of ["doctorConfirmed", "personalizationCompleted"]) if (typeof value[key] === "boolean") result[key] = value[key];
  for (const key of ["dueDate", "lastPeriodStartDate"]) {
    const date = value[key];
    if (date === "" || (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date)) result[key] = date;
  }
  return result;
};

export const normalizeOnboardingDraft = (value, ownerUserId) => {
  if (!record(value) || typeof value.ownerUserId !== "string" || !value.ownerUserId || value.ownerUserId.length > 160 || (ownerUserId !== undefined && value.ownerUserId !== ownerUserId) || !onboardingDraftSteps.includes(value.step) || typeof value.updatedAt !== "string" || !Number.isFinite(Date.parse(value.updatedAt))) return null;
  return { ownerUserId: value.ownerUserId, step: value.step, updatedAt: new Date(value.updatedAt).toISOString(), answers: normalizeOnboardingDraftAnswers(value.answers) };
};
