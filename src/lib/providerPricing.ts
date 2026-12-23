import type { Field, ModelDef, Params } from "./types";
import type { PriceTable, ApiGateway } from "./api";

const PRICED_OPTION_FIELDS = new Set([
  "model", "model_type", "model_version", "version", "tier", "engine",
  "resolution", "image_size", "quality", "quality_mode", "mode", "product_version", "duration", "duration_s", "video_time", "gmode", "task_type", "total_count", "output_type", "length", "mediakit_resolution",
]);

export function isProviderPricedField(field: Pick<Field, "key" | "type">): boolean {
  return field.type === "select" && PRICED_OPTION_FIELDS.has(field.key);
}

/**
 * Return visible fields for the active gateway without stripping registered options.
 * Pricing and execution eligibility remain enforced separately by quoteNode and engine.ts.
 */
export function providerAwareFields(
  def: ModelDef,
  params: Params,
  _gateway: ApiGateway,
  _table: PriceTable | null,
  _manual: Record<string, string> = {},
): Field[] {
  return def.fields.filter((field) => !field.show || field.show(params));
}
