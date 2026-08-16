with open('src/pages/AuditTrail.tsx', 'r') as f:
    lines = f.readlines()

# Remove the extra </div> at line 455 (index 454)
# Line 455 (index 454) is '    </div>\n' - the extra one
if lines[454].strip() == '</div>' and lines[454].startswith('    '):
    # Remove this line
    del lines[454]
    print('Removed extra </div> at line 455')
else:
    print(f'Line 455 content: {repr(lines[454])}')

with open('src/pages/AuditTrail.tsx', 'w') as f:
    f.writelines(lines)

print('Fixed!')