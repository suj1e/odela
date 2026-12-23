#!/usr/bin/env node
// 契约校验：官方 OpenRPC meta-schema 校验 openrpc.json，Ajv 校验所有 JSON Schema 与 examples。
// 官方 meta-schema 固定存档在 contracts/meta/；校验器与格式扩展来自 apps/desktop devDependencies。
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const root = process.cwd();
const contractsDir = path.join(root, "contracts");
const schemasDir = path.join(contractsDir, "schemas");
const examplesDir = path.join(contractsDir, "examples");
const openrpcId = "urn:odela:contracts:openrpc.json";

const require = createRequire(path.join(root, "apps", "desktop", "package.json"));
const Ajv2020 = require("ajv/dist/2020").default;
const addFormats = require("ajv-formats").default;

const errors = [];

function formatErrors(ajvErrors) {
  return (ajvErrors || [])
    .slice(0, 6)
    .map((err) => `${err.instancePath || "/"} ${err.message}`)
    .join("; ");
}

function check(validator, value, label) {
  if (!validator) {
    errors.push(`${label}: 缺少校验器`);
    return;
  }
  if (!validator(value)) {
    errors.push(`${label}: ${formatErrors(validator.errors)}`);
  }
}

function normalizeMetaRefs(node) {
  if (Array.isArray(node)) return node.map(normalizeMetaRefs);
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "$ref" && typeof value === "string" && value.startsWith("https://meta.json-schema.tools") && !value.startsWith("https://meta.json-schema.tools/")) {
      out[key] = value.replace("https://meta.json-schema.tools", "https://meta.json-schema.tools/");
    } else {
      out[key] = normalizeMetaRefs(value);
    }
  }
  return out;
}

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

// 官方 meta-schema 原样存档；加载时去掉自定义 $schema 声明并统一 meta.json-schema.tools 末尾斜杠。
const jsonSchemaMeta = JSON.parse(await readFile(path.join(contractsDir, "meta", "json-schema-meta-schema.json"), "utf8"));
delete jsonSchemaMeta.$schema;
const openrpcMeta = normalizeMetaRefs(JSON.parse(await readFile(path.join(contractsDir, "meta", "openrpc-1.3-meta-schema.json"), "utf8")));
delete openrpcMeta.$schema;
ajv.addSchema(jsonSchemaMeta);
ajv.addSchema(openrpcMeta);
const validateOpenrpcMeta = ajv.getSchema("https://meta.open-rpc.org/");

// 用存档的 JSON Schema 2020-12 官方 meta-schema 校验 contracts/schemas/*.schema.json。
const schemaMetaAjv = new Ajv2020({ validateSchema: false, strict: false, meta: false });
addFormats(schemaMetaAjv);
const meta2020Dir = path.join(contractsDir, "meta", "2020-12");
for (const file of (await readdir(path.join(meta2020Dir, "meta"))).filter((name) => name.endsWith(".json")).sort()) {
  schemaMetaAjv.addSchema(JSON.parse(await readFile(path.join(meta2020Dir, "meta", file), "utf8")));
}
schemaMetaAjv.addSchema(JSON.parse(await readFile(path.join(meta2020Dir, "schema.json"), "utf8")));
const validateJsonSchema2020 = schemaMetaAjv.getSchema("https://json-schema.org/draft/2020-12/schema");
if (!validateJsonSchema2020) errors.push("contracts/meta/2020-12/schema.json: 无法编译官方 2020-12 meta-schema");

const openrpc = JSON.parse(await readFile(path.join(contractsDir, "openrpc.json"), "utf8"));
check(validateOpenrpcMeta, openrpc, "contracts/openrpc.json vs OpenRPC meta-schema");

if (openrpc.openrpc !== "1.3.2") errors.push(`openrpc.openrpc 应为 1.3.2，实际 ${openrpc.openrpc}`);

// 加载 contracts/schemas/*.schema.json 并确保全部可编译、引用可解析。
const schemaFiles = (await readdir(schemasDir)).filter((name) => name.endsWith(".schema.json")).sort();
for (const file of schemaFiles) {
  try {
    const schema = JSON.parse(await readFile(path.join(schemasDir, file), "utf8"));
    check(validateJsonSchema2020, schema, `contracts/schemas/${file} vs JSON Schema 2020-12 meta-schema`);
    ajv.addSchema(schema);
  } catch (err) {
    errors.push(`contracts/schemas/${file}: 加载失败: ${err.message}`);
  }
}
for (const file of schemaFiles) {
  try {
    const schema = JSON.parse(await readFile(path.join(schemasDir, file), "utf8"));
    if (!schema.$id) errors.push(`contracts/schemas/${file}: 缺少 $id`);
    else if (!schema.$id.startsWith("urn:odela:contracts:schemas:")) errors.push(`contracts/schemas/${file}: $id 必须是 urn:odela:contracts:schemas:<file>，实际 ${schema.$id}`);
    else if (!ajv.getSchema(schema.$id)) errors.push(`contracts/schemas/${file}: Ajv 未注册 ${schema.$id}`);
  } catch (err) {
    errors.push(`contracts/schemas/${file}: 编译失败: ${err.message}`);
  }
}

// 把 openrpc components 挂到 JSON Schema 根上，验证组件引用与结果 schema 可编译。
ajv.addSchema({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: openrpcId,
  components: openrpc.components,
});

function absoluteOpenrpcRefs(node) {
  if (Array.isArray(node)) return node.map(absoluteOpenrpcRefs);
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    out[key] = key === "$ref" && typeof value === "string" && value.startsWith("#/") ? openrpcId + value : absoluteOpenrpcRefs(value);
  }
  return out;
}

function compile(schema, label) {
  try {
    return ajv.compile(schema);
  } catch (err) {
    errors.push(`${label}: 编译失败: ${err.message}`);
    return null;
  }
}

for (const name of Object.keys(openrpc.components?.schemas || {})) {
  compile(absoluteOpenrpcRefs({ $ref: `#/components/schemas/${name}` }), `components.schemas.${name}`);
}

const methodNames = new Set();
const paramValidators = new Map();
const resultValidators = new Map();
for (const method of openrpc.methods || []) {
  if (methodNames.has(method.name)) errors.push(`methods: 重名 ${method.name}`);
  methodNames.add(method.name);
  if (method.paramStructure !== "by-name") errors.push(`${method.name}: paramStructure 应为 by-name`);
  const properties = {};
  const required = [];
  const seenParams = new Set();
  for (const param of method.params || []) {
    if (seenParams.has(param.name)) errors.push(`${method.name}: 参数重名 ${param.name}`);
    seenParams.add(param.name);
    properties[param.name] = absoluteOpenrpcRefs(param.schema);
    if (param.required) required.push(param.name);
  }
  paramValidators.set(
    method.name,
    compile({ type: "object", additionalProperties: false, properties, required }, `${method.name} params`),
  );
  resultValidators.set(
    method.name,
    compile(absoluteOpenrpcRefs(method.result?.schema || false), `${method.name} result`),
  );
}

const schemaIds = {
  Config: "urn:odela:contracts:schemas:config.schema.json",
  BotMeta: "urn:odela:contracts:schemas:meta.schema.json",
  Message: "urn:odela:contracts:schemas:message.schema.json",
  Messages: "urn:odela:contracts:schemas:messages.schema.json",
  Attachment: "urn:odela:contracts:schemas:attachment.schema.json",
  ReadState: "urn:odela:contracts:schemas:read.schema.json",
  Event: "urn:odela:contracts:schemas:events.schema.json",
  JsonRpcRequest: "urn:odela:contracts:schemas:jsonrpc.schema.json#/$defs/request",
  JsonRpcSuccess: "urn:odela:contracts:schemas:jsonrpc.schema.json#/$defs/successResponse",
  JsonRpcError: "urn:odela:contracts:schemas:jsonrpc.schema.json#/$defs/errorResponse",
};
const validators = {};
for (const [name, id] of Object.entries(schemaIds)) {
  try {
    validators[name] = ajv.getSchema(id) || compile({ $ref: id }, `schema ${id}`);
  } catch (err) {
    validators[name] = null;
    errors.push(`schema ${id}: 编译失败: ${err.message}`);
  }
  if (!validators[name] && !errors.some((error) => error.includes(id))) errors.push(`schema ${id}: 不存在或无法编译`);
}

function readJson(file) {
  return readFile(file, "utf8").then((text) => JSON.parse(text));
}

function parseNdjson(text, label) {
  const out = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (line.trim() === "") continue;
    try {
      out.push(JSON.parse(line));
    } catch (err) {
      errors.push(`${label}:${index + 1}: 无效 JSON: ${err.message}`);
    }
  }
  return out;
}

const exampleFiles = (await readdir(examplesDir)).sort();
const handledExamples = new Set();
const resultMethods = new Map([
  ["jsonrpc-response.json", "bots.list"],
  ["jsonrpc-config-response.json", "config.get"],
  ["jsonrpc-suggest-response.json", "bots.suggest"],
  ["jsonrpc-answer-response.json", "messages.answer"],
  ["jsonrpc-markread-response.json", "messages.markRead"],
  ["jsonrpc-context-response.json", "messages.context"],
  ["jsonrpc-update-bot-response.json", "bots.update"],
  ["jsonrpc-search-response.json", "search.query"],
  ["jsonrpc-attachments-import-response.json", "attachments.import"],
  ["jsonrpc-attachments-read-response.json", "attachments.read"],
  ["jsonrpc-attachments-discard-response.json", "attachments.discard"],
]);

const errorEntries = Object.entries(openrpc.components?.errors || {}).map(([name, entry]) => ({ name, ...entry }));

for (const file of exampleFiles) {
  const full = path.join(examplesDir, file);
  const label = `contracts/examples/${file}`;
  if (file === "config.json") {
    check(validators.Config, await readJson(full), label);
  } else if (file === "bot-meta.json") {
    check(validators.BotMeta, await readJson(full), label);
  } else if (file === "attachment.json") {
    check(validators.Attachment, await readJson(full), label);
  } else if (file === "read.json") {
    check(validators.ReadState, await readJson(full), label);
  } else if (file === "messages.jsonl") {
    const messages = parseNdjson(await readFile(full, "utf8"), label);
    messages.forEach((message, index) => check(validators.Message, message, `${label}:${index + 1}`));
    check(validators.Messages, messages, label);
  } else if (file === "events.ndjson") {
    const events = parseNdjson(await readFile(full, "utf8"), label);
    if (events.length === 0) errors.push(`${label}: 不能为空`);
    const eventTypes = new Set(openrpc["x-odela-events"]?.eventTypes || []);
    for (const [index, event] of events.entries()) {
      check(validators.Event, event, `${label}:${index + 1}`);
      if (!eventTypes.has(event.type)) errors.push(`${label}:${index + 1}: 未在 x-odela-events 声明的事件类型 ${event.type}`);
    }
    for (const type of eventTypes) {
      if (!events.some((event) => event.type === type)) errors.push(`${label}: 缺少事件类型 ${type} 的示例`);
    }
  } else if (file.endsWith("-request.json")) {
    const request = await readJson(full);
    check(validators.JsonRpcRequest, request, label);
    if (!methodNames.has(request.method)) {
      errors.push(`${label}: OpenRPC 未定义方法 ${request.method}`);
    } else {
      check(paramValidators.get(request.method), request.params ?? {}, `${label} params`);
    }
  } else if (file === "jsonrpc-error.json") {
    const response = await readJson(full);
    check(validators.JsonRpcError, response, label);
    const matched = errorEntries.find(
      (entry) => entry.code === response.error?.code && entry.data?.kind === response.error?.data?.kind,
    );
    if (!matched) errors.push(`${label}: components.errors 中没有匹配 code/data.kind 的错误定义`);
  } else if (resultMethods.has(file)) {
    const method = resultMethods.get(file);
    const response = await readJson(full);
    check(validators.JsonRpcSuccess, response, label);
    check(resultValidators.get(method), response.result, `${label} vs ${method} result`);
  } else {
    errors.push(`${label}: 未归类的 example，无法校验`);
  }
  handledExamples.add(file);
}

for (const file of exampleFiles) {
  if (!handledExamples.has(file)) errors.push(`contracts/examples/${file}: 未校验`);
}

if (errors.length) {
  console.error(`check-contracts: ${errors.length} 个问题`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(
  `check-contracts: 通过（OpenRPC ${openrpc.openrpc} meta-schema + ${schemaFiles.length} 个 schema + ${exampleFiles.length} 个 examples）`,
);
