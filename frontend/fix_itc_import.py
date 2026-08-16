with open('src/pages/ITCReversal.tsx', 'r') as f:
    content = f.read()

old = "}\n\nimport { FileText, Save, CheckCircle, AlertTriangle } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/ITCReversal.tsx', 'w') as f:
        f.write(content)
    print('Fixed ITCReversal!')
else:
    print('Pattern not found')
    idx = content.find("import { FileText, Save, CheckCircle, AlertTriangle }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')