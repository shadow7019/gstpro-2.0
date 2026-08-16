with open('src/pages/ImportExport.tsx', 'r') as f:
    lines = f.readlines()

# Find the second occurrence of fetchJobs (after line 200)
start_idx = -1
for i, line in enumerate(lines):
    if i > 200 and 'const fetchJobs = async () => {' in line:
        start_idx = i
        break

# Find the return statement
end_idx = -1
for i in range(len(lines)-1, -1, -1):
    if lines[i].strip().startswith('return ('):
        end_idx = i
        break

print(f'Start: {start_idx}, End: {end_idx}')

if start_idx >= 0 and end_idx > start_idx:
    # Remove the duplicate block
    new_lines = lines[:start_idx] + lines[end_idx:]
    with open('src/pages/ImportExport.tsx', 'w') as f:
        f.writelines(new_lines)
    print(f'Removed lines {start_idx+1} to {end_idx}')
else:
    print('Could not find boundaries')