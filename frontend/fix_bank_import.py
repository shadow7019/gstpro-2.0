with open('src/pages/BankReconciliation.tsx', 'r') as f:
    content = f.read()

old = "}\n\nimport { Building2, Upload, Eye, Link2, Unlink2, RefreshCw, Plus, Settings } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/BankReconciliation.tsx', 'w') as f:
        f.write(content)
    print('Fixed BankReconciliation!')
else:
    print('Pattern not found')
    idx = content.find("import { Building2, Upload, Eye, Link2, Unlink2, RefreshCw, Plus, Settings }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')