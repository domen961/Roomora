import { t } from "./i18n";
import { ForShopper } from "./refusal";

/** "too_big": the table doesn't seem to fit; the shopper may still want to see it. */
export type PhotoProblemKind = "not_a_room" | "no_floor" | "too_big";

const TEXTS = {
  not_a_room: ["notRoomTitle", "notRoom"],
  no_floor:   ["noFloorTitle", "noFloor"],
  too_big:    ["tooBigTitle", "tooBig"],
} as const;

/** Nothing failed, but no picture is made of this photo. Thrown before anything is paid for. */
export class PhotoProblem extends ForShopper {
  readonly kind: PhotoProblemKind;
  readonly title: string;
  constructor(kind: PhotoProblemKind, size = "") {
    super(t(TEXTS[kind][1]).replace("{size}", size));
    this.name = "PhotoProblem";
    this.kind = kind;
    this.title = t(TEXTS[kind][0]);
  }
}
