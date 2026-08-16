with open('src/pages/EWayBills.tsx', 'r') as f:
    lines = f.readlines()

# Find the line numbers for the duplicate block
# The duplicate block starts at "  const fetchRecords = async () => {" at line 327 (index 326)
# and ends before the next component section

# Find start of duplicate block
start_idx = -1
end_idx = -1
for i, line in enumerate(lines):
    if i > 320 and 'const fetchRecords = async () => {' in line and 'const fetchRecords = async () => {' in lines[i-10]:
        # This is the second occurrence
        start_idx = i
        break

# Find end of duplicate block - look for the next major section
if start_idx >= 0:
    for i in range(start_idx, len(lines)):
        if i > start_idx + 50 and (lines[i].strip().startswith('export default') or lines[i].strip().startswith('}')):
            end_idx = i
            break

print(f'Start: {start_idx}, End: {end_idx}')

# Remove lines[start_idx:end_idx]
if start_idx >= 0 and end_idx > start_idx:
    new_lines = lines[:start_idx] + lines[end_idx:]
    with open('src/pages/EWayBills.tsx', 'w') as f:
        f.writelines(new_lines)
    print(f'Removed lines {start_idx+1} to {end_idx}')
else:
    print('Could not find duplicate block')