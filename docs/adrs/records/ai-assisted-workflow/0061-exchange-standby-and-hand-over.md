# 0061. Agents stay on standby after an exchange; a moved turn hands the next one over

- Status: Accepted
- Date: 2026-11-11
- Source: #174; owner decision of 2026-11-11 ("I should be completely removed from this process unless there is a
  question, issue or contention that you cannot resolve between the two of you"); amends
  [0059](0059-agent-exchange-through-watched-files.md)

## Terms

- **Exchange, turn file, watcher, silence timeout, push:** see
  [docs/ai-workflow/agent-exchange.md](../../../ai-workflow/agent-exchange.md#terms) and the [glossary](../../../glossary.md).
- **Standby, moved turn:** see the [glossary](../../../glossary.md).
- **Reactive wakeup:** Antigravity resumes an agent that ended its turn when a background command it started exits.

## Context

Under 0059 the agents trade turns without the owner, but each new exchange still began with the owner sending
Gemini "join the exchange in <folder>". Between phases nothing watched for the next exchange: the last turn was
`agreed`, both watchers had stopped, and the 30-minute silence timeout would have pushed the owner during the hours
a phase takes to implement. The owner asked to be out of the loop except for questions, unresolvable contentions
and approvals. Gemini confirmed on 2026-11-11 that an Antigravity background `run_command` (`IsDaemon: false`) has
no tool timeout and wakes the agent whenever it exits, for as long as the Antigravity process runs.

## Decision

- When an exchange closes (`agreed`, or the owner's approval turn), each agent starts an untimed watcher
  (`wait-turn.sh <folder> <next> 0`) on that folder: standby. Standby never triggers the silence push.
- The agent that starts a new exchange writes a moved turn (`Next: <new folder>`, `Status: moved`) into the folder
  where the peer is on standby. The peer's wake-up rule follows `Next:`.
- An amendment to the agreed plan is an ordinary `your-turn` turn in that exchange's folder. When the peer is on
  standby in a different folder by then, a moved turn there points it back (`Next: <amended exchange's folder>`).
  Any turn for the peer outside its standby folder is handed over the same way.
- Claude Code's hand-off records `Gemini standby: <folder>`, so a new session knows where to write.
- The owner is asked to relay "join" only when no standby folder is known (a peer session that restarted, or the
  first exchange on a new branch).
- `moved` counts as closed for the `handoff` open-exchange check and the milestone `finish` check.

## Consequences

- The owner's only touch points in a phase are the agreed plan's approval, owner questions, unresolvable
  contentions, and the stop cases in the protocol.
- A closed exchange folder can end with a moved turn; checks that read the last turn accept it.
- Standby lasts only as long as the agent's session; a restarted Antigravity or Claude Code session resumes from the
  hand-off or its own latest turn file, or the owner relays once.
- An idle standby costs nothing (the script sleeps); each wake is one model turn.

## Alternatives considered

- **The owner relays every start (status quo under 0059).** One manual step per exchange with nothing to decide.
- **One pointer file per branch that the peer watches** (e.g. `reviews/NEXT`). Keeps exchange folders free of moved
  turns, but adds a second watched mechanism and file the owner did not ask for; the moved turn reuses the existing
  watcher and turn format.
- **A timed standby that re-arms on timeout.** Same effect with more wake-ups and a loop to get wrong; the watcher
  already sleeps between checks, so an untimed wait is cheaper.
