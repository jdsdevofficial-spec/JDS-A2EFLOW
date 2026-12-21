import type { Field, ModelDef, Params } from "./types";
import type { PriceTable, ApiGateway } from "./api";
import { rv } from "./registry/helpers";
import { estimateA2eCreditsFromParams } from "./a2eCreditPricing";
import { estimateModelUsd } from "./modelSwitch";

const PRICED_OPTION_FIELDS = new Set([
  "model", "model_type", "model_version", "version", "tier", "engine",
  "resolution", "image_size", "quality", "quality_mode", "mode", "product_version", "duration", "duration_s", "video_time", "gmode", "task_type", "total_count", "output_type", "length", "mediakit_resolution",
]);

export function isProviderPricedField(field: Pick<Field, "key" | "type">): boolean {
  return field.type === "select" && PRICED_OPTION_FIELDS.has(field.key);
}

/** Filter selectable variants against the selected gateway's exact published price source. */
export function providerAwareFields(
  def: ModelDef,
  params: Params,
  gateway: ApiGateway,
  table: PriceTable | null,
  manual: Record<string, string> = {},
): Field[] {
  return def.fields.filter((field) => !field.show || field.show(params)).map((field) => {
    if (!isProviderPricedField(field) || !field.options) return field;
    return {
      ...field,
      options: (current: Params) => {
        const options = rv(field.options, current) ?? [];
        return options.filter((option) => {
          const candidate = { ...params, ...current, [field.key]: option.value };
          if (gateway === "a2e") {
            const manualInputs = Object.fromEntries(Object.entries(manual).map(([key, value]) => [
              key, String(value ?? "").split(/[\s,;]+/).filter(Boolean),
            ]));
            const imagePort = def.ports.some((port) => (Array.isArray(port.type) ? port.type : [port.type]).includes("image"));
            if (imagePort && !manualInputs.image?.length) manualInputs.image = ["__provider_option_probe__"];
            const refs = manualInputs.image?.length ?? 0;
            return estimateA2eCreditsFromParams(def, candidate, refs, manualInputs) !== null;
          }
          if (gateway === "cheapdev") {
            if (!table?.usdPrices || !table.units) return false;
            const estimate = estimateModelUsd(def, candidate, table);
            return estimate !== null && estimate.source !== "observed";
          }
          return false;
        });
      },
    };
  });
}
