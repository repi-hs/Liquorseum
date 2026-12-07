export interface Photo {
  id: string;
  originalUrl: string;
  thumbnailUrl: string;
  detailUrl: string;
}

// Each null entry consumes the next uploaded file. Other entries are existing photo IDs.
export type ItemPhotoOrder = (string | null)[];

export interface Item {
  id: string;
  name: string;
  company: string;
  alcoholContent: number;
  volume: number | null;
  remarks: string;
  category: string;
  productionMethod: string;
  geographicalClassification: string;
  bottleMaterial: string;
  photos: Photo[];
}

export type ItemInput = Omit<Item, "id" | "photos">;
export interface ActionState {
  error?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}

export interface ItemFormState extends ActionState {
  editVersion?: string;
  openLatest?: boolean;
}

export interface ItemToggleState<Notice extends string> {
  error?: string;
  notice?: Notice;
}

export type CollectionActionState = ItemToggleState<"collected" | "collection-removed">;
export type WishActionState = ItemToggleState<"wished" | "wish-removed">;
