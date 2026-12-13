import { describe, expect, it } from "vitest";
import { readNativeQaConfig } from "./test-native-storage.mjs";

const NAME = "smart_nutrition_qa_local1234";
const config = (provider = "postgres") => ({ SN_NATIVE_QA_PROVIDER: provider, SN_NATIVE_QA_DATABASE: NAME,
  SN_NATIVE_QA_CONFIRM_DATABASE: NAME, SN_NATIVE_QA_POSTGRES_URL: `postgresql://localhost:5432/${NAME}`,
  SN_NATIVE_QA_MONGO_URI: `mongodb://localhost:27017/${NAME}?replicaSet=qa` });

describe("native storage acceptance isolation guards (no database connection)", () => {
  it.each(["SMART_NUTRITION_DATABASE_URL", "DATABASE_URL", "POSTGRES_URL", "SMART_NUTRITION_MONGO_URI", "SMART_NUTRITION_MONGODB_URI", "MONGODB_URI"])(
    "refuses either D2/native target when it matches the production alias %s", (alias) => {
      for (const provider of ["postgres", "mongodb"]) {
        const env = config(provider), uri = provider === "postgres" ? env.SN_NATIVE_QA_POSTGRES_URL : env.SN_NATIVE_QA_MONGO_URI;
        expect(() => readNativeQaConfig({ ...env, [alias]: uri })).toThrow("PRODUCTION_CONNECTION_REFUSED");
      }
    }
  );
  it.each(["secondary", "secondaryPreferred", "nearest"])("refuses a Mongo native target with non-primary preference %s", (preference) => {
    expect(() => readNativeQaConfig({ ...config("mongodb"), SN_NATIVE_QA_MONGO_URI: `mongodb://localhost/${NAME}?readPreference=${preference}` }))
      .toThrow("QA_CONNECTION_TARGET_MISMATCH");
  });
  it("does not select a database or use production env implicitly", () => {
    expect(() => readNativeQaConfig({ DATABASE_URL: "postgresql://localhost/production" })).toThrow("QA_PROVIDER_REQUIRED");
    expect(() => readNativeQaConfig({ ...config(), SN_NATIVE_QA_POSTGRES_URL: undefined })).toThrow("QA_CONNECTION_REQUIRED");
  });
  it("requires a dedicated database name and an exact independent confirmation", () => {
    expect(() => readNativeQaConfig({ ...config(), SN_NATIVE_QA_DATABASE: "smart-nutrition" })).toThrow("QA_DATABASE_NAME_REQUIRED");
    expect(() => readNativeQaConfig({ ...config(), SN_NATIVE_QA_CONFIRM_DATABASE: "wrong" })).toThrow("QA_DATABASE_CONFIRMATION_REQUIRED");
  });
  it("rejects production connections and query-option database bypasses", () => {
    const env = config();
    expect(() => readNativeQaConfig({ ...env, DATABASE_URL: env.SN_NATIVE_QA_POSTGRES_URL })).toThrow("PRODUCTION_CONNECTION_REFUSED");
    expect(() => readNativeQaConfig({ ...env, SN_NATIVE_QA_POSTGRES_URL: `postgresql://localhost/${NAME}?options=-csearch_path%3Dprivate` })).toThrow("QA_CONNECTION_TARGET_MISMATCH");
    expect(() => readNativeQaConfig({ ...env, SN_NATIVE_QA_POSTGRES_URL: "postgresql://localhost/production" })).toThrow("QA_CONNECTION_TARGET_MISMATCH");
  });
  it("checks the actual parsed Mongo database, including URI dbName overrides", () => {
    expect(() => readNativeQaConfig({ ...config("mongodb"), SN_NATIVE_QA_MONGO_URI: "mongodb://localhost/production" })).toThrow("QA_CONNECTION_TARGET_MISMATCH");
    expect(() => readNativeQaConfig({ ...config("mongodb"), SN_NATIVE_QA_MONGO_URI: `mongodb://localhost/${NAME}?dbName=production` })).toThrow();
  });
  it.each(["postgres", "mongodb"])("accepts only the explicit QA target for %s", (provider) => {
    expect(readNativeQaConfig(config(provider))).toMatchObject({ provider, name: NAME });
  });
});
