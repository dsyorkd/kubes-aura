import { useState } from "react";
import { useCreateGPIO, useNodeGPIO, useWriteGPIO, valid } from "@/api/hooks";
import type { PiNode } from "@/api/types";
import { Button, ErrorState, Field, inputClass } from "@/components/ui";

const DEFAULT_PIN = 17; // BCM 17, a common first-LED pin

/** Set up a GPIO pin on a node and switch it from the browser: the "it's real" moment. */
export default function BlinkLed({ nodes }: { nodes: PiNode[] }) {
  const [nodeId, setNodeId] = useState<number | "">("");
  const [pin, setPin] = useState(DEFAULT_PIN);
  const [worked, setWorked] = useState(false);
  const id = nodeId === "" ? nodes[0]?.id ?? 0 : nodeId;
  const gpio = useNodeGPIO(id);
  const create = useCreateGPIO(id);
  const write = useWriteGPIO(id);
  const led = gpio.data?.devices.find((d) => d.direction === "output");

  function set(value: number) {
    if (led) write.mutate({ id: led.id, value }, { onSuccess: () => setWorked(true) });
  }

  return (
    <div className="space-y-4 text-sm">
      <p>
        Wire an LED and a resistor (around 330 Ω) between a GPIO pin and ground, then switch it from here. No LED? A multimeter on the pin works too.
      </p>
      <Field label="Which node?">
        <select className={inputClass} value={id} onChange={(e) => setNodeId(Number(e.target.value))}>
          {nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
      </Field>
      {!led ? (
        <>
          {create.error && <ErrorState error={create.error} />}
          <Field label="GPIO pin (BCM number)" hint="Pin 17 is physical pin 11.">
            <input className={inputClass} type="number" min={0} max={40} value={pin} onChange={(e) => setPin(Number(e.target.value))} />
          </Field>
          <Button disabled={!valid(id) || create.isPending}
            onClick={() => create.mutate({ name: `led-${pin}`, node_id: id, pin_number: pin, direction: "output", pull_mode: "none", device_type: "digital" })}>
            {create.isPending ? "Setting up…" : "Set up the pin"}
          </Button>
        </>
      ) : (
        <>
          {write.error && <ErrorState error={write.error} />}
          <div className="flex items-center gap-2">
            <Button disabled={write.isPending} onClick={() => set(1)}>Turn on</Button>
            <Button variant="outline" disabled={write.isPending} onClick={() => set(0)}>Turn off</Button>
            <span className="text-slate-500">Pin {led.pin_number} is {led.value ? "on" : "off"}.</span>
          </div>
          {worked && <p className="text-green-700 dark:text-green-400">That worked. Your browser just moved a pin on a node.</p>}
        </>
      )}
    </div>
  );
}
