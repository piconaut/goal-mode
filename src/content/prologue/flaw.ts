// Ruth's flaw (PRO-04, docs/prologue-design.md §3.4, §11.1): the starting policy is BASEPOL plus a resource group
// nobody remembers, DDFLIMIT, with the whole DDF class in it. It is applied at run creation as a starting command,
// so every prologue chapter begins from it and the Day 1 policy never has it.
import type { Command } from '../../sim/core/commands';
import type { ServiceDefinition } from '../../sim/wlm/types';
import { BASEPOL } from '../wlm/basepol';
import { DDF_LIMIT } from './tuning';

/** BASEPOL with DDFPRD capped by DDFLIMIT (§3.4). The policy name stays BASEPOL: nothing tells the player it differs. */
export const PROLOGUE_POLICY: ServiceDefinition = {
  ...structuredClone(BASEPOL),
  resourceGroups: [DDF_LIMIT],
  classes: BASEPOL.classes.map((c) => (c.id === 'DDFPRD' ? { ...c, resourceGroup: DDF_LIMIT.id } : c)),
};

/** The starting command that installs the flaw (applied by `startingSim`, like a difficulty's starting fixes). */
export const PROLOGUE_STARTING_COMMANDS: Command[] = [{ kind: 'ACTIVATE_POLICY', definition: PROLOGUE_POLICY }];
