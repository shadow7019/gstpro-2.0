with open('src/pages/ImportExport.tsx', 'r') as f:
    content = f.read()

old = "}\n\nimport { Info, Building2, Download } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/ImportExport.tsx', 'w') as f:
        f.write(content)
    print('Fixed!')
else:
    print('Pattern not found')
    idx = content.find("import { Info, Building2, Download }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')