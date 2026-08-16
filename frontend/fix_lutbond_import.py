with open('src/pages/LUTBond.tsx', 'r') as f:
    content = f.read()

old = "}\n\nimport { Shield, CreditCard, Building2, Download, Star } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/LUTBond.tsx', 'w') as f:
        f.write(content)
    print('Fixed LUTBond!')
else:
    print('Pattern not found')
    idx = content.find("import { Shield, CreditCard, Building2, Download, Star }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')