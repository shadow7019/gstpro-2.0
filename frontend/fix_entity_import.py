with open('src/pages/EntityManagement.tsx', 'r') as f:
    content = f.read()

# Remove the duplicate import at the end
old = "}\n\nimport { Building2, Star, UserPlus, XCircle, Copy, Shield } from 'lucide-react'"
new = "}"

if old in content:
    content = content.replace(old, new)
    with open('src/pages/EntityManagement.tsx', 'w') as f:
        f.write(content)
    print('Fixed!')
else:
    print('Pattern not found')
    # Show context around the duplicate
    idx = content.find("import { Building2, Star, UserPlus, XCircle, Copy, Shield }")
    if idx >= 0:
        print(f'Found at {idx}: {repr(content[idx:idx+80])}')