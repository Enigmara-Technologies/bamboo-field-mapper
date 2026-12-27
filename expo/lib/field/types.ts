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
  /** BST's facilitators and ambassadors, for the "who helped you sign up" choice. Kept so it works with no internet. */
  helpers?: Helper[];
}

/** A facilitator or ambassador a farmer can name as the person who helped them sign up. */
export interface Helper {
  id: string;
  name: string;
  /** Where they work, for telling two people with the same name apart. */
  place?: string;
  role: "facilitator" | "ambassador";
}

/** "user": someone with a BST account who is not a farmer, facilitator or ambassador. */
export type Role = "user" | "farmer" | "facilitator" | "ambassador";

/** One farmer in a facilitator's network, as the server counts them. */
export interface NetworkFarmer {
  id: string;
  name: string;
  registered: number;
  approved: number;
  /** Clumps still waiting for BST's check. */
  pending: number;
  /** Clumps BST did not accept. */
  rejected: number;
}

/** What the server last said about the farmers a facilitator or ambassador signed up. */
export interface Network {
  role: "facilitator" | "ambassador";
  /** Paid per approved clump each month for farmers signed up directly. */
  directRate: number;
  /** Paid to an ambassador per approved clump each month for the farmers of the facilitators they oversee. */
  supervisionRate: number;
  currency: string;
  months: number;
  farmers: number;
  farmersWithClumps: number;
  registered: number;
  approved: number;
  pending: number;
  rejected: number;
  /** Only for ambassadors: the facilitators they oversee and those facilitators' farmers. */
  supervised: { facilitators: number; farmers: number; registered: number; approved: number } | null;
  list: NetworkFarmer[];
  at: number;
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
  /** The name typed on the phone; sent with each record so staff can catch a mistyped ID. */
  name: string;
  /** True when the ID was made on this phone because the farmer had none yet. */
  temporary?: boolean;
  addedAt: number;
  stats?: FarmerStats;
  /**
   * Who helped this farmer sign up. Not set or null: not answered yet, or the server holds no link.
   * Once the server holds a link it is the server's that shows here, also after BST changed it.
   */
  helper?: { id: string; name: string } | null;
  /** The server has confirmed the link. */
  helperSent?: boolean;
  /** The server did not know the ID the farmer gave for their helper: the farmer is asked again. */
  helperRefused?: boolean;
  /** What this person is at BST, as the server last said. */
  role?: Role;
  network?: Network;
  /** The version of the terms the back office says this person has not agreed to yet. They cannot use the app until they have. */
  termsDue?: string | null;
}

/** A plot: an outline the farmer drew, filled by the app with bamboo at the planting distance. One file on the phone each. */
export interface AreaRecord {
  id: string;
  /** The farmer who was signed in when the plot was drawn. It never changes afterwards. */
  farmerId: string;
  /** The plot number the app gave it: 1, 2, 3… for each farmer. */
  number: number;
  /** The corners in the order they are joined; the last joins the first. */
  boundary: { lat: number; lng: number }[];
  areaM2: number;
  /** The planting distance the clumps were placed with. */
  spacingM: number;
  /** One H3 resolution 15 cell for each clump. */
  cells: string[];
  /** Places inside the outline left out because bamboo was already registered there or too close. */
  skipped: number;
  /** Where the phone was when the plot was last saved. */
  deviceLat: number;
  deviceLng: number;
  accuracyM: number | null;
  createdAt: number;
  updatedAt: number;
  /** Goes up by one with every saved change; the server keeps the newest. */
  revision: number;
  sync: "waiting" | "sent";
  sentAt?: number;
  /** How many clumps the server holds for this plot, from the last version it confirmed. */
  sentCells?: number;
  /** Clumps the server turned down when it received the plot: another farmer's bamboo got there first. */
  refused?: number;
  /** The farmer deleted a plot the server already holds: it waits here until the server has been told. */
  deleted?: boolean;
  attempts: number;
}
