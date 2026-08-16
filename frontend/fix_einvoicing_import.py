with open('src/pages/EInvoicing.tsx', 'r') as f:
    content = f.read()

old = "}\n\nimport { User, ShoppingCart, Plus, Trash2, Copy, Download, Barcode } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/EInvoicing.tsx', 'w') as f:
        f.write(content)
    print('Fixed EInvoicing!')
else:
    print('Pattern not found')
    idx = content.find("import { User, ShoppingCart, Plus, Trash2, Copy, Download, Barcode }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')