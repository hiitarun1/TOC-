"use strict";

// Each opening bracket has exactly one matching closing bracket.
const pairs = new Map([["(", ")"], ["[", "]"], ["{", "}"], ["<", ">"], ["⟨", "⟩"]]);
const closers = new Set(pairs.values());
const states = { q0: "q₀", q1: "q₁", qf: "qꜰ" };
const operators = new Set(["+", "-", "−", "*", "/", "×", "÷", "·", "%", "^", "**"]);

// Group multi-character values into single tokens. Positions start at 1.
function tokenize(source, implicit) {
  const tokens = [];
  const pattern = /\s+|[0-9.]+(?:[eE][+\-−]?\d+)?|[a-zA-Z_][a-zA-Z_0-9]*|π|\*\*|./gu;

  for (const match of source.matchAll(pattern)) {
    const text = match[0];
    const pos = match.index + 1;
    if (/^\s+$/.test(text)) continue;

    let kind = "unknown";
    if (pairs.has(text)) kind = "open";
    else if (closers.has(text)) kind = "close";
    else if (operators.has(text)) kind = "operator";
    else if (text === "√") kind = "root";
    else if (text === "!") kind = "factorial";
    else if (/^[a-zA-Z_π]/.test(text)) kind = "name";
    else if (/^[0-9.]/.test(text)) {
      const valid = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+\-−]?\d+)?$/.test(text);
      kind = valid ? "number" : "badNumber";
    }

    // In algebra mode, make the implied multiplication visible in the trace.
    const before = tokens.at(-1)?.kind;
    const valueBefore = ["number", "name", "close", "factorial"].includes(before);
    const inferred = valueBefore && (
      kind === "open" || kind === "root" ||
      (kind === "name" && before !== "name") ||
      (kind === "number" && ["close", "factorial"].includes(before))
    );
    if (implicit && inferred) {
      tokens.push({ text: "×", kind: "operator", pos, inserted: true });
    }
    tokens.push({ text, kind, pos });
  }

  // END is a special token, separate from a variable named END.
  tokens.push({ text: "END", kind: "end", pos: source.length + 1 });
  return tokens;
}

// q0 needs a value. q1 has a complete value. qf is the accepting state.
// Every snapshot remembers the stack top so Back can restore an earlier step.
function simulate(tokens) {
  let state = "q0";
  let top = null; // null represents the bottom marker Z₀.
  const steps = [{
    from: state, state, top, edge: "begin", action: "Start in q₀",
    reason: "Read from left to right. An opening bracket goes on the stack until its matching partner appears.",
    index: -1, status: "ready"
  }];

  for (let i = 0; i < tokens.length; i++) {
    const { text, kind, pos, inserted } = tokens[i];
    const previous = tokens[i - 1];
    const from = state;
    let edge = "";
    let action = "";
    let reason = "";
    let error = "";
    let partner = -1;

    if (kind === "end") {
      if (!previous) error = "Enter an arithmetic expression first.";
      else if (state === "q0") {
        error = "The expression ends after “" + previous.text + "”. Add a number, variable or complete group.";
        if (top) error += " Then close “" + top.text + "” with “" + pairs.get(top.text) + "”.";
      } else if (top) {
        partner = top.index;
        error = "Missing “" + pairs.get(top.text) + "” for “" + top.text +
                "” at position " + top.pos + ". Close the innermost group first.";
      } else {
        state = "qf";
        edge = "finish";
        action = "Accept";
        reason = "The expression is complete. All brackets match and only Z₀ remains on the stack.";
      }
    } else if (kind === "badNumber") {
      error = "“" + text + "” is an invalid number. Use a number such as 12 or 3.5.";
    } else if (kind === "unknown") {
      error = "“" + text + "” is outside the supported arithmetic symbols.";
    } else if (kind === "open") {
      if (state !== "q0") {
        error = "Insert a multiplication sign or another operator before “" + text + "”.";
      } else {
        // Push by linking a new top to the previous one.
        top = { text, pos, index: i, below: top, depth: (top?.depth ?? 0) + 1 };
        edge = "push";
        action = "Push " + text;
        reason = "Save “" + text + "” on top of the stack. Read a value inside this group before closing it with “" + pairs.get(text) + "”.";
      }
    } else if (kind === "close") {
      if (!top) {
        error = "There is no opening bracket for “" + text + "”.";
      } else {
        partner = top.index;
        const expected = pairs.get(top.text);
        if (text !== expected) {
          error = "Expected “" + expected + "” to close “" + top.text + "” from position " +
                  top.pos + ", but found “" + text + "”. The stack stays unchanged.";
        } else if (state !== "q1") {
          error = previous?.kind === "open"
            ? "This group is empty. Place a value between “" + top.text + "” and “" + text + "”."
            : "Finish the expression inside this group before writing “" + text + "”.";
        } else {
          edge = "pop";
          action = "Pop " + top.text;
          reason = "“" + text + "” matches “" + top.text + "” from position " + top.pos +
                   ". Remove that opening bracket. The group now acts as one value.";
          top = top.below; // Pop only when both the type and the syntax match.
        }
      }
    } else if (kind === "name" || kind === "number") {
      if (state !== "q0") {
        error = "An operator is missing before “" + text + "”.";
      } else {
        state = "q1";
        edge = "read";
        action = kind === "number" ? "Read number" : "Read variable";
        reason = "“" + text + "” supplies a value. Move to q₁ and leave the stack unchanged.";
      }
    } else if (kind === "factorial") {
      if (state !== "q1") error = "Factorial needs a value before it, as in 5!.";
      else {
        edge = "pop";
        action = "Factorial";
        reason = "The factorial applies to the preceding value. Stay in q₁ without changing the stack.";
      }
    } else if (kind === "root") {
      if (state !== "q0") error = "Add an operator before the square root.";
      else {
        edge = "push";
        action = "Square root";
        reason = "A square root needs a value or group next. Stay in q₀ without changing the stack.";
      }
    } else if (state === "q1") {
      state = "q0";
      edge = "binary";
      action = inserted ? "Implied ×" : "Read operator";
      reason = inserted
        ? "The two adjacent terms imply multiplication. The dashed × was inserted automatically."
        : "“" + text + "” joins two values. Return to q₀ to read the right side.";
    } else {
      const atStart = !previous || previous.kind === "open";
      const minus = text === "-" || text === "−";
      const canSign = atStart || (previous?.kind === "operator" && steps.at(-1).edge === "binary");
      if ((minus && canSign) || (text === "+" && atStart)) {
        edge = "push";
        action = "Read sign";
        reason = "“" + text + "” gives the next value its sign. Stay in q₀ until a value arrives.";
      } else {
        error = "A value is required here. Replace “" + text + "” with a number, variable or group.";
      }
    }

    if (error) {
      action = kind === "end" ? "Reject at end" : "Reject at position " + pos;
      reason = error;
    }
    const status = error ? "rejected" : state === "qf" ? "accepted" : "reading";
    steps.push({ index: i, from, state, top, edge, action, reason, status, partner });
    if (error || state === "qf") break; // Report the first error only.
  }
  return steps;
}

// Display and playback
const byId = id => document.getElementById(id);
const input = byId("expression");
const tape = byId("tokens");
const trace = byId("trace");
let tokens, steps;
let cursor = 0;
let timer = null;

function element(tag, text, className = "") {
  const item = document.createElement(tag);
  item.className = className;
  item.textContent = text;
  return item;
}

function prepare() {
  pause();
  tokens = tokenize(input.value, byId("implicit").checked);
  steps = simulate(tokens);
  cursor = 0;
  trace.replaceChildren();
  tape.replaceChildren();
  for (const token of tokens) {
    const chip = element("span", token.text, "token");
    chip.title = token.kind === "end" ? "End of input" : "Position " + token.pos;
    if (token.inserted) {
      chip.classList.add("inserted");
      chip.title = "Implied multiplication";
    }
    tape.append(chip);
  }
  tape.scrollTop = 0;
  render();
}

function drawStack(top) {
  const stack = byId("stack");
  stack.replaceChildren();
  const count = top?.depth ?? 0;
  byId("depth").textContent = count + (count === 1 ? " open bracket" : " open brackets");
  for (let item = top; item; item = item.below) {
    const row = element("div", "", "slot");
    row.append(element("strong", item.text), element("span", "Position " + item.pos +
      " · Needs “" + pairs.get(item.text) + "”"));
    if (item === top) row.append(element("b", "TOP"));
    stack.append(row);
  }
  const bottom = element("div", "", "slot");
  bottom.append(element("strong", "Z₀"), element("span", "Bottom marker"));
  if (!top) bottom.append(element("b", "TOP"));
  stack.append(bottom);
  stack.scrollTop = 0;
}

function transition(step) {
  if (step.index < 0) return "Start → q₀";
  const target = step.status === "rejected" ? "Stop" : states[step.state];
  return states[step.from] + " → " + target;
}

function updateTrace() {
  while (trace.rows.length > cursor + 1) trace.deleteRow(-1);
  const scroll = trace.parentElement;
  const fragment = document.createDocumentFragment();
  for (let n = trace.rows.length; n <= cursor; n++) {
    const step = steps[n];
    const symbols = [];
    let item = step.top;
    // Bound long trace cells. The live stack always shows every bracket.
    while (item && symbols.length < 16) {
      symbols.push(item.text);
      item = item.below;
    }
    const stackText = ["Z₀", ...(item ? ["…"] : []), ...symbols.reverse()].join(" ");
    const row = element("tr", "", step.status);
    const read = step.index < 0 ? "—" : tokens[step.index].text;
    for (const value of [n, read, transition(step), step.action, stackText, step.reason]) {
      row.append(element("td", value));
    }
    fragment.append(row);
  }
  trace.append(fragment);
  scroll.scrollTop = scroll.scrollHeight;
}

function render() {
  const step = steps[cursor];
  const last = cursor === steps.length - 1;
  const rejected = step.status === "rejected";
  document.body.dataset.status = step.status;
  const labels = { ready: "Ready", reading: "Reading", accepted: "Accepted", rejected: "Rejected" };
  byId("badge").textContent = labels[step.status];
  byId("counter").textContent = "Step " + cursor;
  byId("action").textContent = step.action;
  byId("reason").textContent = step.reason;
  byId("move").textContent = transition(step);
  byId("meaning").textContent = rejected
    ? "Stopped in " + states[step.state] + ". No valid move is available."
    : step.state === "qf" ? "Accepted. The double circle is the final state."
    : step.state === "q0" ? "q₀ is waiting for a value."
    : step.top ? "q₁ has a value. The next closing bracket must be “" + pairs.get(step.top.text) + "”."
    : "q₁ has a value. The expression can end here.";

  document.querySelectorAll("svg .active").forEach(group => group.classList.remove("active"));
  byId(step.state).classList.add("active");
  if (step.edge) byId(step.edge).classList.add("active");

  for (let i = 0; i < tape.children.length; i++) {
    const chip = tape.children[i];
    chip.classList.toggle("done", i < step.index);
    chip.classList.toggle("current", i === step.index);
    chip.classList.toggle("wrong", i === step.index && rejected);
    chip.classList.toggle("paired", i === step.partner);
  }
  const chip = tape.children[step.index];
  if (!chip) tape.scrollTop = 0;
  else if (chip.offsetTop < tape.scrollTop ||
           chip.offsetTop + chip.offsetHeight > tape.scrollTop + tape.clientHeight) {
    tape.scrollTop = chip.offsetTop - 10;
  }

  drawStack(step.top);
  updateTrace();
  byId("back").disabled = cursor === 0;
  byId("next").disabled = last;
  byId("end").disabled = last;
  byId("start").textContent = timer !== null ? "Pause" : last ? "Replay" : cursor ? "Resume" : "Run PDA";
}

function pause() {
  clearInterval(timer);
  timer = null;
}

function goTo(n) {
  pause();
  cursor = Math.max(0, Math.min(n, steps.length - 1));
  render();
}

function play() {
  if (timer !== null) {
    goTo(cursor);
    return;
  }
  if (cursor === steps.length - 1) goTo(0);
  function tick() {
    cursor++;
    if (cursor >= steps.length - 1) pause();
    render();
  }
  timer = setInterval(tick, 900);
  tick();
}

byId("form").addEventListener("submit", event => {
  event.preventDefault();
  play();
});
input.addEventListener("input", prepare);
byId("implicit").addEventListener("change", prepare);
byId("back").addEventListener("click", () => goTo(cursor - 1));
byId("next").addEventListener("click", () => goTo(cursor + 1));
byId("reset").addEventListener("click", () => goTo(0));
byId("end").addEventListener("click", () => goTo(steps.length - 1));
document.querySelectorAll(".examples button").forEach(button => {
  button.addEventListener("click", () => {
    input.value = button.textContent;
    prepare();
    play();
  });
});
prepare();
