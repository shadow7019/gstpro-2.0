with open('src/pages/GSTR2AReconciliation.tsx', 'r') as f:
    lines = f.readlines()

line = lines[576]
target = "variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}"

print(f'Line contains target: {target in lines[576]}')
print(f'Line: {repr(lines[576])}')
print(f'Target: {repr(target)}')
print(f'Equal: {lines[576].find(target) >= 0}')

# Find the exact substring
idx = lines[576].find('variant={m.gstr2a?.invoice_type')
if idx >= 0:
    print(f'Found at index {idx}')
    print(f'Context: {repr(lines[576][idx:idx+92])}')
    # Replace from idx
    before = lines[576][:idx]
    after = lines[576][idx+92:]
    new_line = before + "variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}" + after
    print(f'New line: {repr(new_line)}')
    lines[576] = new_line
    with open('src/pages/GSTR2AReconciliation.tsx', 'w') as f:
        f.writelines(lines)
    print('Fixed via index!')
else:
    print('Substring not found')