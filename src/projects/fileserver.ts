import type { AppStatus } from "@/api/types";
import { isPresent, phaseLabel } from "./pihole";

export { isPresent, phaseLabel };

/** Where the agent keeps the files when no folder is named. */
export const DEFAULT_FOLDER = "/var/lib/pi-agent/fileserver-files";

/** The places a chosen folder may be: where disks and network drives are mounted. The node checks this again. */
export const SHARE_ROOTS = ["/srv", "/mnt", "/media"];

export interface FileServerForm {
  nodeId: number;
  /** Empty means the agent's own folder. */
  folder: string;
  share: string;
  user: string;
  readOnly: boolean;
}

/** The problems with the form, in plain words; empty when it can go ahead. */
export function formProblems(f: FileServerForm): string[] {
  const out: string[] = [];
  if (!f.nodeId) out.push("Pick the node that has the disk.");
  if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(f.share)) out.push("The share's name should start with a letter and use letters, digits, - and _ (32 at most).");
  if (!/^[a-z][a-z0-9_-]{0,31}$/.test(f.user)) out.push("The user name should be lowercase letters, digits, - and _, starting with a letter.");
  if (["root", "nobody", "guest", "daemon", "bin", "sys", "smb"].includes(f.user)) out.push(`"${f.user}" is a name the system already uses: pick another.`);
  if (f.folder !== "") {
    if (!/^\/[A-Za-z0-9._@+/ -]{1,1000}$/.test(f.folder) || f.folder.includes("//") || f.folder.split("/").some((p) => p === "." || p === "..") || (f.folder.length > 1 && f.folder.endsWith("/"))) {
      out.push("The folder should be a full path with plain characters, no . or .. parts and no slash at the end.");
    } else if (!SHARE_ROOTS.some((r) => f.folder.startsWith(`${r}/`))) {
      out.push(`The folder should be inside ${SHARE_ROOTS.join(", ")}, where disks are mounted. System folders are never shared.`);
    }
  }
  return out;
}

/** Settings for the controller. The page makes the password, so it is always sent. */
export function settingsOf(f: FileServerForm, password: string, dataChoice?: "reuse" | "move_aside"): Record<string, string> {
  const s: Record<string, string> = { password, user: f.user, share: f.share, read_only: f.readOnly ? "yes" : "no" };
  if (f.folder) s.folder = f.folder;
  if (dataChoice) s.existing_data = dataChoice;
  return s;
}

/** The address a Mac, a Windows PC or a phone connects to. */
export const shareAddress = (ip: string, share: string, os: "mac" | "windows") => (os === "mac" ? `smb://${ip}/${share}` : `\\\\${ip}\\${share}`);

/** The port the app listens on, from its status; undefined until it reports one. */
export const smbPort = (s?: AppStatus) => s?.endpoints.find((e) => e.name === "smb")?.port;

/** What a person can do about a failed deploy, from the agent's message. */
export function failureHint(message?: string): string {
  const m = (message ?? "").toLowerCase();
  if (m.includes("port is already allocated") || m.includes("address already in use")) return "Something on that node already answers on the file sharing port (445). Another file server may be running there: stop it, or put this on another node.";
  if (m.includes("folder")) return "The node would not share that folder. It must exist, be inside /srv, /mnt or /media, and not hold the agent's own files.";
  if (m.includes("docker")) return "Installing or starting Docker failed on that node. Check it has internet access and enough free space, then try again.";
  return "Try again, and check the node's internet access and free disk space.";
}
