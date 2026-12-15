#include <bits/stdc++.h>
using namespace std;

// .at() past the end throws, and nothing catches it
int main() {
    long long a, b;
    cin >> a >> b;
    vector<long long> v;
    cout << v.at(a) + b << "\n";
}
