with open('src/pages/GSTR2AReconciliation.tsx', 'r') as f:
    lines = f.readlines()

# Line 577 (index 576) needs fixing
line = lines[576]
print(f'Original: {repr(line)}')

# Fix the badge variant
if 'variant={m.gstr2a?.invoice_type === \'B2B\' ? \'default\' : \'secondary\'}{m.gstr2a?.invoice_type}' in lines[576]:
    lines[576] = lines[576].replace(
        "variant={m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary'}{m.gstr2a?.invoice_type}",
        "variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}{m.gstr2a?.invoice_type}"
    )
    print('Fixed!')
else:
    print('Pattern not found in line')
    print(f'Line content: {repr(lines[576])}')

with open('src/pages/GSTR2AReconciliation.tsx', 'w') as f:
    f.writelines(lines)
print('Done!')