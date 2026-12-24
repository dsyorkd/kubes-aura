import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PiConfigView as PiConfigData } from "@/api/hooks";
import { PiConfigPreview, PiConfigView, piConfigNeedsAck, piConfigNext, piConfigRequest, piConfigStanding, piConfigStateText } from "./PiConfig";

const view: PiConfigData = {
  supported: true, path: "/boot/firmware/config.txt", one_time: true, state: "none",
  settings: [
    { id: "i2c", description: "The I2C bus", file: "off", running: "no" },
    { id: "audio", description: "Audio", file: "on", running: "yes" },
    { id: "spi", description: "SPI", file: "conditional", running: "unknown", note: "It is also set in a section of config.txt for certain models or conditions, so it is not changed from here." },
    { id: "uart", description: "Serial", file: "off", running: "no", risk: "On a Pi 3 or 4 this also moves Bluetooth." },
  ],
};
const html = (v: PiConfigData) => renderToString(<QueryClientProvider client={new QueryClient()}><PiConfigView nodeId={1} view={v} /></QueryClientProvider>);

describe("config.txt settings", () => {
  it("turns a setting the other way and offers nothing where the file keeps it for certain models", () => {
    expect(piConfigNext(view.settings![0])).toBe("on");
    expect(piConfigNext(view.settings![1])).toBe("off");
    expect(piConfigNext(view.settings![2])).toBeNull();
    expect(piConfigRequest(view, view.settings![2], false, false)).toBeNull();
  });
  it("stages where a one-time boot is there and changes at once only with a yes where it is not", () => {
    expect(piConfigRequest(view, view.settings![0], false, true)).toEqual({ action: "stage", setting: "i2c", value: "on", ack_risk: undefined, dry_run: true });
    expect(piConfigRequest({ one_time: false }, view.settings![0], true, false)).toEqual({ action: "set_permanent", setting: "i2c", value: "on", ack_risk: true, dry_run: undefined });
    expect(piConfigNeedsAck(view, view.settings![0])).toBe(false);
    expect(piConfigNeedsAck(view, view.settings![3])).toBe(true);
    expect(piConfigNeedsAck({ one_time: false }, view.settings![0])).toBe(true);
  });
  it("says what the file and the running system show", () => {
    expect(piConfigStanding(view.settings![0])).toBe("off in the file, not in use now");
    expect(piConfigStanding(view.settings![2])).toBe("set for certain models only, whether it is in use now is not known");
  });
  it("lists every setting with its warning and note", () => {
    const t = html(view);
    expect(t).toContain("i2c");
    expect(t).toContain("moves Bluetooth");
    expect(t).toContain("for certain models or conditions");
    expect(t).toContain("I read the warning above");
    expect(t).toContain("Review turning it");
    expect(t).toContain(piConfigStateText(view));
  });
  it("shows the staged change and the way to try it", () => {
    const t = html({ ...view, state: "staged", staged_setting: "i2c", staged_value: "on", diff: ["+ [all]", "+ dtparam=i2c_arm=on"] });
    expect(t).toContain("Try it with one reboot");
    expect(t).toContain("dtparam=i2c_arm=on");
    expect(t).toContain("switch its power off and on");
    expect(t).toContain("old settings");
  });
  it("offers keeping only after the trial worked, and hides the settings meanwhile", () => {
    const t = html({ ...view, state: "worked" });
    expect(t).toContain("Keep the change");
    expect(t).not.toContain("Review turning it");
  });
  it("says why nothing is offered, and warns where no one-time boot exists", () => {
    expect(html({ supported: false, path: "/boot/config.txt", unsupported: "config.txt includes other files" })).toContain("includes other files");
    const t = html({ ...view, one_time: false, one_time_note: "firmware from before October 2022" });
    expect(t).toContain("No one-time boot here");
    expect(t).toContain("repaired by hand");
  });
  it("shows the lines a change would touch before it is staged", () => {
    const t = renderToString(<PiConfigPreview diff={["- dtparam=i2c_arm=on,i2c_arm_baudrate=400000", "+ dtparam=i2c_arm=off,i2c_arm_baudrate=400000"]} oneTime busy={false} onApply={() => {}} onCancel={() => {}} />);
    expect(t).toContain("i2c_arm_baudrate=400000");
    expect(t).toContain("Stage the change");
  });
});
