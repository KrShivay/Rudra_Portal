const nativeControls = new Set(["button", "input", "select", "textarea", "a"]);

const muiControls = new Set([
  "Autocomplete",
  "Button",
  "Checkbox",
  "Fab",
  "IconButton",
  "Link",
  "ListItemButton",
  "MenuItem",
  "Radio",
  "Select",
  "Switch",
  "Tab",
  "TextField",
  "ToggleButton",
]);

// Shared controls and components that use testId for their built-in actions.
const uiControls = new Set([
  "AadhaarField",
  "ApiOutcomeDialog",
  "Button",
  "CopyButton",
  "DataTable",
  "EmptyState",
  "FilterBar",
  "MaskedBalance",
  "OtpForm",
  "OtpInput",
  "PagePagination",
  "PaginationBar",
  "PaymentAmountField",
  "PinInput",
  "QuickAmounts",
  "ReceiptCard",
  "ResultDialog",
  "SearchSelect",
  "SegmentedTabs",
  "SensitiveInput",
  "ServiceShortcuts",
  "StepperForm",
  "SummaryCard",
  "TpinDialog",
]);

function importBinding(scope, name) {
  for (; scope; scope = scope.upper) {
    const variable = scope.set.get(name);
    if (variable) {
      const [definition] = variable.defs;
      return definition?.type === "ImportBinding" ? definition.node : undefined;
    }
  }
}

function isControl(name, scope) {
  if (name.type === "JSXIdentifier" && nativeControls.has(name.name)) return true;

  const local = name.type === "JSXMemberExpression" ? name.object : name;
  if (local.type !== "JSXIdentifier") return false;
  const binding = importBinding(scope, local.name);
  if (binding?.parent.type !== "ImportDeclaration") return false;

  const source = binding.parent.source.value;
  let imported;
  if (name.type === "JSXMemberExpression") {
    if (binding.type !== "ImportNamespaceSpecifier") return false;
    imported = name.property.name;
  } else if (binding.type === "ImportSpecifier") {
    imported = binding.imported.name ?? binding.imported.value;
  } else if (binding.type === "ImportDefaultSpecifier") {
    imported = "default";
  }

  if (imported === "default" && source.startsWith("@mui/material/")) {
    imported = source.slice("@mui/material/".length);
  }
  if (source === "@rd/ui") return uiControls.has(imported);
  return (
    muiControls.has(imported) &&
    (source === "@mui/material" || source === `@mui/material/${imported}`)
  );
}

export default {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      missingId: "Add a stable testId or data-testid to this interactive element.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (
          node.attributes.some(
            (attribute) =>
              attribute.type === "JSXSpreadAttribute" ||
              attribute.name.name === "testId" ||
              attribute.name.name === "data-testid",
          )
        ) {
          return;
        }
        if (isControl(node.name, context.sourceCode.getScope(node))) {
          context.report({ node: node.name, messageId: "missingId" });
        }
      },
    };
  },
};
