export type RecordKind = "spot" | "photo" | "video" | "note";

/** One thing the farmer recorded. Written to the phone before anything else happens to it. */
export interface FieldRecord {
  id: string;
  kind: RecordKind;
  /** The planting point: an H3 resolution 15 cell (resolution 14 in records made before the finer grid). */
  cell: string;
  resolution: number;
  cellLat: number;
  cellLng: number;
  /** Where the phone was when the record was made. */
  deviceLat: number;
  deviceLng: number;
  accuracyM: number | null;
  altitudeM: number | null;
  createdAt: number;
  note?: string;
  /** File name inside the app's own media folder; the folder path is resolved at read time. */
  mediaName?: string;
  mime?: string;
  /** "rejected": the server answered that this spot cannot be registered. The record stays on the phone. */
  sync: "waiting" | "sent" | "rejected";
  rejectReason?: RejectReason;
  sentAt?: number;
  attempts: number;
}

export type RejectReason = "cell_taken" | "too_close";

/** The shared list of registered bamboo cells and the planting distance, as last received from the server. */
export interface SharedGrid {
  /** Every cell any farmer has registered a bamboo spot in. */
  cells: string[];
  /** The server's bookmark: sent back so only changes are downloaded next time. */
  cursor: string | null;
  minSpacingM: number;
  updatedAt: number | null;
}
