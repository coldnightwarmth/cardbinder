// Mainnet Mi Note Cards (Mons Shop). fN and rfN refer to the same numbered card.
// bN and rbN identify packs, whose contents are never inferred from the pack ID.
export const MINOTE_COLLECTION_MINT = "BtEknBg1b9ZLJHLTGJcadxeQhQwtdVsoPGDrc9cXwczG";
export const MINOTE_CARD_COUNT = 1430;
export const MINOTE_TENSOR_SLUG = "22af56d5-8cba-498c-8624-f42dd7677126";
export const MINOTE_CDN = "https://cdn.lil.org/nft/mi_note_cards";

export function getMiNoteCardRecord(asset) {
  if (asset?.burnt || !asset?.grouping?.some(group =>
    group.group_key === "collection" && group.group_value === MINOTE_COLLECTION_MINT
  )) return null;
  const mint = String(asset.id || "").trim();
  const metadata = asset.content?.metadata || {};
  const trait = key => String(metadata.attributes?.find(entry =>
    String(entry?.trait_type).trim().toLowerCase() === key
  )?.value ?? "").trim().toLowerCase();
  const type = trait("type");
  if (!mint || (type && type !== "card" && type !== "card receipt")) return null;

  // Some DAS entries have the mint and metadata URL before attributes arrive.
  const uri = String(asset.content?.json_uri || "").trim();
  const path = uri.match(/\/json\/(r?)f(\d+)\.json(?:$|[?#])/i);
  const name = String(metadata.name || "").trim().match(/^(receipt\s*·\s*)?card\s*#?\s*(\d+)$/i);
  if (uri && !path) return null;
  const number = Number(path?.[2] ?? name?.[2]);
  if (!Number.isInteger(number) || number < 1 || number > MINOTE_CARD_COUNT) return null;
  const redeemed = path?.[1] || name?.[1] || type === "card receipt" || trait("redeemed") === "true";
  return [number, redeemed ? "redeemed" : "pulled", mint];
}

export function buildMiNoteStatusCards(assets) {
  const cards = Array.from({ length: MINOTE_CARD_COUNT }, (_, i) => [i + 1, "in pack", ""]);
  for (const asset of assets) {
    const record = getMiNoteCardRecord(asset);
    if (!record) continue;
    const index = record[0] - 1;
    if (cards[index][1] !== "redeemed") cards[index] = record;
  }
  return cards;
}
