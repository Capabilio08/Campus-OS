// Campus OS uses one quiet identity for every module; colour is kept for actions and status.
export interface Tint { bg: string; fg: string; edge: string }
const QUIET: Tint = { bg: "#eef2f7", fg: "#0c1020", edge: "#d3dce8" };
export const tintOf = (_key: string): Tint => QUIET;
