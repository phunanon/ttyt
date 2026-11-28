import { BodySigHeaders, NonceSigHeaders } from './crypto';
import { Contacts } from './hooks/useViewStore';
import { MailMetadata } from './types';

let queue = Promise.resolve();
const wait = () => new Promise<void>(r => setTimeout(r, 1_024));
type Init = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};
/** Queued fetch, authenticated as `seckey` if given (signed upon dequeue) */
export function Fetch(url: string, init: Init = {}, seckey?: Seckey) {
  const res = queue.then(async () => {
    const method = init.method ?? 'GET';
    const auth = seckey && (await NonceSigHeaders(seckey, method, url));
    return fetch(url, { ...init, headers: { ...init.headers, ...auth } });
  });
  queue = res.then(wait, wait);
  return res;
}

export const fetchContacts = async ({ pubkey, seckey }: Keys) => {
  const res = await Fetch(`/ttyt/v1/contacts/${pubkey.hex}`, {}, seckey);
  if (res.status !== 200) {
    alert('Failed to fetch contacts: ' + (await res.text()));
    return;
  }
  return (await res.json()) as Contacts;
};

export const deleteMail = async ({ pubkey, seckey }: Keys, id: number) => {
  const url = `/ttyt/v1/mail/${pubkey.hex}/${id}`;
  const res = await Fetch(url, { method: 'DELETE' }, seckey);
  if (res.status !== 200) {
    alert('Failed to delete mail: ' + (await res.text()));
  }
  return res.status === 200;
};

export const deleteContact = async ({ pubkey, seckey }: Keys, id: string) => {
  const url = `/ttyt/v1/contacts/${pubkey.hex}/${id}`;
  const res = await Fetch(url, { method: 'DELETE' }, seckey);
  if (res.status !== 204) {
    alert('Failed to delete contact: ' + (await res.text()));
  }
  return res.status === 204;
};

export const fetchAllMail = async ({ pubkey, seckey }: Keys) => {
  const url = `/ttyt/v1/mail/${pubkey.hex}/0/9999999999`;
  const res = await Fetch(url, {}, seckey);
  if (res.status !== 200) {
    alert('Failed to fetch mail: ' + (await res.text()));
    return;
  }
  return (await res.json()) as MailMetadata[];
};

export const registerIdentity = async (
  pubkey: string,
  nonce: string,
  nonceSig: string,
) => {
  const res = await Fetch(`/ttyt/v1/identity/${pubkey}`, {
    method: 'PUT',
    headers: { 'X-TTYT-NONCE': nonce, 'X-TTYT-NONCE-SIG': nonceSig },
  });
  if (res.status === 201) return true;
  alert(`Failed to submit identity: ${res.status} ${await res.text()}`);
  return false;
};

export type NonceSigHeaders = {
  'X-TTYT-PUBKEY': string;
  'X-TTYT-NONCE': string;
  'X-TTYT-NONCE-SIG': string;
};
export const sendMail = async (
  { pubkey, seckey }: Keys,
  to: string,
  body: string,
  nonceHeaders?: NonceSigHeaders,
) => {
  const bodySigHeaders = await BodySigHeaders(seckey, body);
  const res = await Fetch(`/ttyt/v1/mail/${pubkey.hex}/${to}`, {
    method: 'PUT',
    headers: { ...bodySigHeaders, ...nonceHeaders },
    body,
  });
  if (res.status === 402) return 402;
  alert(`${res.status}: ${await res.text()}`);
  return res.status;
};
