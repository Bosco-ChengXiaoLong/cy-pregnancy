/** 云档案严格 DTO：只投影结构化和白名单字段，不上传昵称、备注、草稿或自由文本。 */
// #ifdef MP-WEIXIN
import { toolDefinitions } from "../data/tool-definitions";
import type { SavedBasis, MeasurementSession } from "./records";
import type { Observation } from "./workspace";

export const CLOUD_POLICY_VERSION = "health-records-v2";
export const CLOUD_PROFILE_DISPLAY_NAME = "孕期档案";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CloudConsent {
  accepted: boolean;
  policyVersion: string;
}
export interface CloudAppointment {
  id: string;
  profileId: string;
  kind: "antenatal_visit";
  date: string;
  time: string;
  status: "planned" | "booked" | "completed" | "skipped";
  revision: number;
}
export interface CloudProfile {
  id: string;
  fetusCount: 1 | 2;
  chorionicity: string;
  state: "active" | "archived";
  basis: SavedBasis | null;
  records: MeasurementSession[];
  basisHistory: SavedBasis[];
  recordHistory: MeasurementSession[];
  observations: Observation[];
  appointments: CloudAppointment[];
}
export interface HealthRecord {
  id: string;
  revision: number;
  profile: CloudProfile;
}
export interface RecordPage {
  items: HealthRecord[];
  hasMore: boolean;
}

const error = (message: string): never => {
  throw new Error(message);
};
function asObject(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    error(field + "无效");
  return value as Record<string, unknown>;
}

function copyBasisInput(input: unknown): SavedBasis["input"] {
  const source = asObject(input, "基准输入");
  const method = source.method;
  const date = source.date;
  if (
    typeof date !== "string" ||
    !ISO_DATE.test(date) ||
    !["LMP", "EDD", "IVF", "CRL", "KNOWN_GA"].includes(String(method))
  )
    error("基准输入无效");
  const validDate = date as string;
  if (method === "LMP" || method === "EDD")
    return { method: method as "LMP" | "EDD", date: validDate };
  if (method === "IVF" && Number.isInteger(source.embryoAgeDays))
    return {
      method: "IVF",
      date: validDate,
      embryoAgeDays: source.embryoAgeDays as number,
    };
  if (
    method === "CRL" &&
    typeof source.crlMm === "number" &&
    Number.isFinite(source.crlMm) &&
    source.crlMm > 0
  )
    return { method: "CRL", date: validDate, crlMm: source.crlMm };
  if (
    method === "KNOWN_GA" &&
    Number.isInteger(source.weeks) &&
    Number.isInteger(source.days)
  )
    return {
      method: "KNOWN_GA",
      date: validDate,
      weeks: source.weeks as number,
      days: source.days as number,
    };
  error("基准输入无效");
}

function copyBasis(input: unknown): SavedBasis {
  const inputObject = asObject(input, "基准数据");
  const { id, method, lmpEquivalent, createdAt } = inputObject;
  if (
    typeof id !== "string" ||
    !id ||
    !["LMP", "EDD", "IVF", "CRL", "KNOWN_GA"].includes(String(method)) ||
    typeof lmpEquivalent !== "string" ||
    !ISO_DATE.test(lmpEquivalent) ||
    typeof createdAt !== "string"
  )
    error("基准数据无效");
  // 字段逐项白名单复制；本机扩展字段、昵称与其他自由内容绝不随对象展开上传。
  return {
    id: id as string,
    method: String(method),
    anchorDate: inputObject.anchorDate as string,
    lmpEquivalent: lmpEquivalent as string,
    edd: inputObject.edd as string,
    referenceIds: inputObject.referenceIds as string[],
    warnings: inputObject.warnings as string[],
    input: copyBasisInput(inputObject.input),
    revisionId:
      typeof inputObject.revisionId === "string"
        ? inputObject.revisionId
        : undefined,
    createdAt: createdAt as string,
  };
}

function copyMeasurement(input: unknown): MeasurementSession {
  const inputObject = asObject(input, "生长记录");
  const { id, profileId, date, gaDays, standard, measurements, efwGrams } =
    inputObject;
  if (
    typeof id !== "string" ||
    !id ||
    typeof profileId !== "string" ||
    !profileId ||
    typeof date !== "string" ||
    !ISO_DATE.test(date) ||
    !Number.isInteger(gaDays) ||
    Number(gaDays) < 0 ||
    Number(gaDays) > 300 ||
    !["INTERGROWTH", "CUHK"].includes(String(standard)) ||
    !measurements ||
    typeof measurements !== "object" ||
    Array.isArray(measurements) ||
    Object.entries(measurements).some(
      ([key, value]) =>
        !["CRL", "BPD", "HC", "AC", "FL"].includes(key) ||
        typeof value !== "number" ||
        !Number.isFinite(value),
    ) ||
    !(
      efwGrams === null ||
      (typeof efwGrams === "number" && Number.isFinite(efwGrams))
    )
  )
    error("生长记录无效");
  const rawInputs = inputObject.rawInputs
    ? Object.fromEntries(
        Object.entries(asObject(inputObject.rawInputs, "rawInputs")).map(
          ([key, value]) => {
            const raw = asObject(value, "测量原始输入");
            if (!("value" in raw) || !("unit" in raw))
              error("测量原始输入无效");
            return [key, { value: raw.value, unit: raw.unit }];
          },
        ),
      )
    : undefined;
  return {
    id: id as string,
    profileId: profileId as string,
    date: date as string,
    gaDays: gaDays as number,
    standard: standard as MeasurementSession["standard"],
    measurements: {
      ...asObject(measurements, "measurements"),
    } as MeasurementSession["measurements"],
    efwGrams: efwGrams as number | null,
    fetus: inputObject.fetus as MeasurementSession["fetus"],
    rawInputs: rawInputs as MeasurementSession["rawInputs"],
    reportedEfwGrams: inputObject.reportedEfwGrams as number | null | undefined,
    basisRevisionId: inputObject.basisRevisionId as string | undefined,
    revision: inputObject.revision as number | undefined,
    formulaVersion: inputObject.formulaVersion as string,
    referenceVersion: inputObject.referenceVersion as string,
  };
}

function copyObservation(input: unknown): Observation {
  const inputObject = asObject(input, "工具观察记录");
  const { id, profileId, tool, date, raw, normalized } = inputObject;
  if (
    typeof id !== "string" ||
    !id ||
    typeof profileId !== "string" ||
    !profileId ||
    typeof tool !== "string" ||
    !tool ||
    typeof date !== "string" ||
    !ISO_DATE.test(date) ||
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Object.hasOwn(raw, "dob") ||
    tool === "age" ||
    !normalized ||
    typeof normalized !== "object" ||
    Array.isArray(normalized) ||
    Object.values(normalized).some(
      (v) => typeof v !== "number" || !Number.isFinite(v),
    )
  )
    error("工具观察记录无效");
  const toolName = tool as string;
  const toolDefinition = toolDefinitions.find(
    (definition) => definition.key === toolName,
  );
  const rawObject = asObject(raw, "raw");
  const allowedRaw = toolName.startsWith("organ:")
    ? new Set(["value", "unit", "numerator", "denominator"])
    : new Set(
        (toolDefinition?.fields ?? [])
          .filter((field) => field.kind !== "text" && field.kind !== "date")
          .map((field) => field.key),
      );
  const safeRaw = Object.fromEntries(
    Object.entries(rawObject).filter(([key, value]) => {
      if (!allowedRaw.has(key) || typeof value !== "string") return false;
      const field = toolDefinition?.fields.find((entry) => entry.key === key);
      return (
        !field?.options ||
        field.options.some((option) => option.value === value)
      );
    }),
  );
  const normalizedObject = asObject(normalized, "normalized");
  const allowedNormalized = toolName.startsWith("organ:")
    ? new Set(["value", "numerator", "denominator"])
    : new Set(
        (toolDefinition?.fields ?? [])
          .filter(
            (field) =>
              field.kind !== "choice" &&
              field.kind !== "text" &&
              field.kind !== "date",
          )
          .map((field) => field.key),
      );
  const safeNormalized = Object.fromEntries(
    Object.entries(normalizedObject).filter(
      ([key, value]) =>
        allowedNormalized.has(key) &&
        typeof value === "number" &&
        Number.isFinite(value),
    ),
  );
  // 只同步工具定义中的数值和受控选项；自由文本、日期、展示标签和未知扩展字段不上传。
  return {
    id: id as string,
    profileId: profileId as string,
    tool: tool as string,
    date: date as string,
    gaDays: inputObject.gaDays as number | null,
    fetus: inputObject.fetus as string,
    raw: safeRaw as Record<string, string>,
    unit: inputObject.unit as Observation["unit"],
    normalized: safeNormalized as Record<string, number>,
    status: inputObject.status as string,
    formulaId: inputObject.formulaId as string,
    values: [],
    referenceIds: inputObject.referenceIds as string[],
    createdAt: inputObject.createdAt as string,
    revision: inputObject.revision as number,
    ...(typeof inputObject.supersedesId === "string"
      ? { supersedesId: inputObject.supersedesId }
      : {}),
  };
}

function copyAppointment(input: unknown): CloudAppointment {
  const inputObject = asObject(input, "产检安排");
  const appointment = asObject(inputObject, "产检安排");
  const { id, profileId, date, time, status, revision } = appointment as {
    id: unknown;
    profileId: unknown;
    date: unknown;
    time: unknown;
    status: unknown;
    revision: unknown;
  };
  if (
    typeof id !== "string" ||
    !UUID.test(id) ||
    typeof profileId !== "string" ||
    !profileId ||
    typeof date !== "string" ||
    !ISO_DATE.test(date) ||
    typeof time !== "string" ||
    !TIME.test(time) ||
    !["planned", "booked", "completed", "skipped"].includes(String(status)) ||
    !Number.isInteger(revision) ||
    Number(revision) < 1
  )
    error("产检安排无效");
  return {
    id: id as string,
    profileId: profileId as string,
    kind: "antenatal_visit",
    date: date as string,
    time: time as string,
    status: status as CloudAppointment["status"],
    revision: revision as number,
  };
}

/** 从本机档案投影出服务端允许的结构化字段；不读取 label/name/location/note/drafts。 */
export function projectCloudProfile(
  input: unknown,
  observations: unknown[],
  appointments: unknown[],
): CloudProfile {
  const inputObject = asObject(input, "未选择本机档案");
  const { id, fetusCount, chorionicity, state } = inputObject as {
    id: unknown;
    fetusCount: unknown;
    chorionicity: unknown;
    state: unknown;
  };
  if (
    typeof id !== "string" ||
    !id ||
    ![1, 2].includes(Number(fetusCount)) ||
    typeof chorionicity !== "string" ||
    !["active", "archived"].includes(String(state))
  )
    error("档案结构无效");
  const basis =
    inputObject.basis === null ? null : copyBasis(inputObject.basis);
  const records = (inputObject.records ?? []) as unknown[];
  const basisHistory = (inputObject.basisHistory ?? []) as unknown[];
  const recordHistory = (inputObject.recordHistory ?? []) as unknown[];
  if (
    !Array.isArray(records) ||
    !Array.isArray(basisHistory) ||
    !Array.isArray(recordHistory) ||
    records.length +
      basisHistory.length +
      recordHistory.length +
      observations.length +
      appointments.length >
      500
  )
    error("档案记录过多，无法一次导入");
  const allRecords = [...records, ...recordHistory];
  const profile = {
    id,
    fetusCount: Number(fetusCount) as 1 | 2,
    chorionicity,
    state: state as CloudProfile["state"],
    basis,
    records: records.map(copyMeasurement),
    basisHistory: basisHistory.map(copyBasis),
    recordHistory: recordHistory.map(copyMeasurement),
    observations: observations.map(copyObservation),
    appointments: appointments.map(copyAppointment),
  };
  if (
    [profile.basis, ...profile.basisHistory].some(
      (item) => item && item.id !== id,
    ) ||
    allRecords.some(
      (record) => (record as MeasurementSession).profileId !== id,
    ) ||
    (Array.isArray(inputObject.observations)
      ? inputObject.observations
      : []
    ).some((o) => (o as Observation).profileId !== id) ||
    (Array.isArray(inputObject.appointments)
      ? inputObject.appointments
      : []
    ).some((a) => (a as CloudAppointment).profileId !== id)
  )
    error("档案内记录归属不一致");
  return { ...profile, id: id as string, chorionicity: chorionicity as string };
}

/** 服务端响应同样按白名单反序列化；不把任意 JSON 直接放进云状态。 */
export function parseHealthRecord(input: unknown): HealthRecord {
  const inputObject = asObject(input, "云服务响应");
  const record = asObject(inputObject, "云服务响应");
  const { id, revision, profile } = record as {
    id: unknown;
    revision: unknown;
    profile: unknown;
  };
  if (
    typeof id !== "string" ||
    !id ||
    !Number.isInteger(revision) ||
    Number(revision) < 1 ||
    !profile ||
    typeof profile !== "object" ||
    Array.isArray(profile)
  )
    error("云服务响应无效");
  const profileObject = asObject(profile, "云服务档案");
  const projected = projectCloudProfile(
    profileObject,
    (Array.isArray(profileObject.observations)
      ? profileObject.observations
      : []) as unknown[],
    (Array.isArray(profileObject.appointments)
      ? profileObject.appointments
      : []) as unknown[],
  );
  if (projected.id !== id) error("云服务响应档案标识不一致");
  return { id: id as string, revision: revision as number, profile: projected };
}

export function parseRecordPage(input: unknown): RecordPage {
  const inputObject = asObject(input, "云服务响应");
  const page = asObject(inputObject, "云服务响应");
  const { items, hasMore } = page as { items: unknown[]; hasMore: unknown };
  if (
    !Array.isArray(items) ||
    typeof hasMore !== "boolean" ||
    items.length > 20
  )
    error("云服务响应无效");
  return { items: items.map(parseHealthRecord), hasMore: hasMore as boolean };
}

export function parseConsent(input: unknown): CloudConsent {
  const inputObject = asObject(input, "授权状态响应");
  if (
    typeof inputObject.accepted !== "boolean" ||
    typeof inputObject.policyVersion !== "string"
  )
    error("授权状态响应无效");
  return {
    accepted: inputObject.accepted as boolean,
    policyVersion: inputObject.policyVersion as string,
  };
}
// #endif
