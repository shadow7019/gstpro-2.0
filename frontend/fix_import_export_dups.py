with open('src/pages/ImportExport.tsx', 'r') as f:
    lines = f.readlines()

# The duplicate block starts at line 217 (index 216) with "  const fetchJobs = async () => {"
# and ends before the return statement at line 331 (index 330)

start_idx = 216  # 0-indexed, line 217
end_idx = 330    # line 331 is "return ("

print(f'Removing lines {start_idx+1} to {end_idx}')

new_lines = lines[:start_idx] + lines[end_idx:]
with open('src/pages/ImportExport.tsx', 'w') as f:
    f.writelines(new_lines)
print(f'Removed lines {start_idx+1} to {end_idx}')