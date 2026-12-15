/**
 * Cheap.dev account notes for UI surfaces that need provider-account guidance.
 * There is deliberately no client-side plan selector: Cheap.dev enforces token and
 * account eligibility on its API, while A2E Flow only displays the USD wallet probe.
 */
export interface AccountFact {
  title: string;
  detail: string;
}

export const ACCOUNT_FACTS: AccountFact[] = [
  {
    title: "Generation uses your prepaid USD balance",
    detail: "Check your spendable balance and add funds in your Cheap.dev account. The app's live price catalog reports USD prices and billing units.",
  },
  {
    title: "API access is account-scoped",
    detail: "Cheap.dev applies token permissions and model availability server-side. A successful price quote is not an entitlement or a guarantee that generation will be accepted.",
  },
];
