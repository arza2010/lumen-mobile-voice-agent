// Numbers the dashboard does NOT measure. They are assumptions, shown as such, and the viewer can
// change them in the business-case box. None of them comes from Lumen Mobile (a made-up company).
export const ASSUMPTIONS = {
  inrPerUsd: 90, // exchange rate used to show model and speech costs, which are priced in US dollars
  humanCostInrPerCall: 80, // fully loaded cost of one call handled by a person, in rupees
  monthlyCalls: 10_000, // calls per month the support line gets
};
