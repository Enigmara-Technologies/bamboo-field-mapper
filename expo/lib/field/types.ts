export type RecordKind = "spot" | "photo" | "video" | "note";

/** One thing the farmer recorded. Written to the phone before anything else happens to it. */
export interface FieldRecord {
  id: string;
  /** The farmer who was signed in when this was recorded. It never changes afterwards. */
  farmerId?: string;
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
  /** What BST pays per clump each month, as set in the back office. Null until the server has sent it. */
  ratePerClump?: number | null;
  currency?: string;
  paymentMonths?: number;
}

/** What the server last said about a farmer. */
export interface FarmerStats {
  /** "unknown": the server has no farmer with this ID. "pending": registered on a phone, not yet confirmed by BST. */
  status: "active" | "pending" | "unknown";
  registered: number;
  approved: number;
  at: number;
}

/** Someone who has signed in on this phone. */
export interface Farmer {
  id: string;
  /** A label for this phone only. BST keeps farmers anonymous, so the name is never sent. */
  name: string;
  /** True when the ID was made on this phone because the farmer had none yet. */
  temporary?: boolean;
  addedAt: number;
  stats?: FarmerStats;
}
