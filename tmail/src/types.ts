export type MailMetadata = {
  id: number;
  sentSec: number;
  identity: string;
  alias?: string;
  body: string;
};
export type BottomPanelView =
  | { view: 'compose'; to?: string }
  | { view: 'contacts' }
  | { view: 'mail'; mail: MailMetadata }
  | { view: 'closed' };
