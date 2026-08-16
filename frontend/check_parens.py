import re

with open('src/pages/EInvoicing.tsx', 'r') as f:
    content = f.read()

# Check for template literals
template = [(m.start(), m.group()[:50]) for m in re.finditer(r'\`.*?\`', content, re.DOTALL)]
print(f'Template literals: {len(template)}')

# Check for arrow functions
arrows = [(m.start(), m.group()[:50]) for m in re.finditer(r'=>', content)]
print(f'Arrow functions: {len(arrows)}')

# Check for function declarations
funcs = [(m.start(), m.group()[:50]) for m in re.finditer(r'function\s', content)]
print(f'Function declarations: {len(funcs)}')

# Check for JSX elements that might have parens
jsx_parens = [(m.start(), m.group()) for m in re.finditer(r'[()]', content)]
print(f'Total parens in file: {len(jsx_parens)}')