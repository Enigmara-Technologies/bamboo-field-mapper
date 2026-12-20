export type RecordKind = "spot" | "photo" | "video" | "note";

/** One thing the farmer recorded. Written to the phone before anything else happens to it. */
export interface FieldRecord {
  id: string;
  kind: RecordKind;
  /** Geode Protocol planting cell (H3 resolution 14). */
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
  sync: "waiting" | "sent";
  sentAt?: number;
  attempts: number;
}
