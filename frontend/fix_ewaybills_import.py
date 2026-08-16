with open('src/pages/EWayBills.tsx', 'r') as f:
    content = f.read()

old = "}\n\nimport { Package, MapPin, MapPinCheck, CheckCircle, Truck, Copy, Download, Plus, Trash2, Save } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/EWayBills.tsx', 'w') as f:
        f.write(content)
    print('Fixed EWayBills!')
else:
    print('Pattern not found')
    idx = content.find("import { Package, MapPin, MapPinCheck, CheckCircle, Truck, Copy, Download, Plus, Trash2, Save }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')