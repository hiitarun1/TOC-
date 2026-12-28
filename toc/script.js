const expressionInput = document.getElementById("expression");
const statusElement = document.getElementById("status");
const messageElement = document.getElementById("message");
const traceBody = document.getElementById("trace");

document.getElementById("validate").addEventListener("click", validate);
document.getElementById("clear").addEventListener("click", clearForm);

expressionInput.addEventListener("keydown", function (event) {
  if (event.key === "Enter") {
    validate();
  }
});

function validate() {
  const expression = expressionInput.value.trim();
  traceBody.replaceChildren();

  if (expression.length === 0) {
    showResult(false, "Please enter an expression.");
    return;
  }

  const tokens = tokenize(expression);

  if (!tokens.valid) {
    showResult(false, tokens.message);
    return;
  }

  const stack = [];
  let expectingOperand = true;
  let error = "";

  for (let i = 0; i < tokens.values.length; i++) {
    const token = tokens.values[i];
    let action = "No stack change";

    if (isOperand(token)) {
      if (!expectingOperand) {
        error = "Add an operator between operands.";
        action = "Syntax error";
      } else {
        expectingOperand = false;
        action = "Read operand";
      }
    } else if (token === "(") {
      if (!expectingOperand) {
        error = "Add an operator before the opening parenthesis.";
        action = "Syntax error";
      } else {
        stack.push("(");
        expectingOperand = true;
        action = "Push (";
      }
    } else if (token === ")") {
      if (expectingOperand) {
        error = "A closing parenthesis must follow an operand or subexpression.";
        action = "Syntax error";
      } else if (stack.length === 0) {
        error = "This closing parenthesis has no matching opening parenthesis.";
        action = "Stack empty";
      } else {
        stack.pop();
        expectingOperand = false;
        action = "Pop (";
      }
    } else {
      if (expectingOperand) {
        error = "An operator must follow an operand or closing parenthesis.";
        action = "Syntax error";
      } else {
        expectingOperand = true;
        action = "Read operator";
      }
    }

    addTraceRow(i + 1, token, action, stack);

    if (error) {
      break;
    }
  }

  if (!error && expectingOperand) {
    error = "The expression ends where an operand is required.";
  }

  if (!error && stack.length > 0) {
    error = "There is an opening parenthesis without a matching closing parenthesis.";
  }

  if (error) {
    showResult(false, error);
  } else {
    showResult(true, "Expression is valid. All parentheses are matched.");
  }
}

function tokenize(expression) {
  const values = [];
  let i = 0;

  while (i < expression.length) {
    const char = expression[i];

    if (/\s/.test(char)) {
      i++;
      continue;
    }

    if (/[a-zA-Z_]/.test(char)) {
      let word = char;
      i++;

      while (i < expression.length && /[a-zA-Z0-9_]/.test(expression[i])) {
        word += expression[i];
        i++;
      }

      values.push(word);
      continue;
    }

    if (/[0-9]/.test(char)) {
      let number = char;
      i++;

      while (i < expression.length && /[0-9.]/.test(expression[i])) {
        number += expression[i];
        i++;
      }

      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(number)) {
        return { valid: false, message: "The expression contains an invalid number." };
      }

      values.push(number);
      continue;
    }

    if ("+-*/()".includes(char)) {
      values.push(char);
      i++;
      continue;
    }

    return {
      valid: false,
      message: "Use only numbers, letters, +, -, *, /, and parentheses."
    };
  }

  return { valid: true, values };
}

function isOperand(token) {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(token) ||
         /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token);
}

function addTraceRow(step, token, action, stack) {
  const row = document.createElement("tr");

  const values = [
    step,
    token,
    action,
    stack.length === 0 ? "Z₀" : `Z₀, ${stack.join(", ")}`
  ];

  for (const value of values) {
    const cell = document.createElement("td");
    cell.textContent = value;
    row.appendChild(cell);
  }

  traceBody.appendChild(row);
}

function showResult(accepted, message) {
  const resultBox = document.querySelector(".result");

  resultBox.classList.remove("accepted", "rejected");
  resultBox.classList.add(accepted ? "accepted" : "rejected");

  statusElement.textContent = accepted ? "Accepted" : "Rejected";
  messageElement.textContent = message;
}

function clearForm() {
  expressionInput.value = "";
  traceBody.replaceChildren();

  const resultBox = document.querySelector(".result");
  resultBox.classList.remove("accepted", "rejected");

  statusElement.textContent = "Result will appear here";
  messageElement.textContent = "Try: (a+b)*c";
  expressionInput.focus();
}