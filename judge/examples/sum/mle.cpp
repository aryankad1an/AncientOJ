#include <bits/stdc++.h>
using namespace std;

// 400 MB of ints, every one written: far past the 64 MB limit
int main() {
    long long a, b;
    cin >> a >> b;
    vector<int> v(100'000'000, 1);
    cout << a + b + v[a % v.size()] - 1 << "\n";
}
